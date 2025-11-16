from fastapi import FastAPI, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sse_starlette.sse import EventSourceResponse
from jose import jwt, JWTError
import asyncio
import json
import datetime
from datetime import timedelta
from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from database import Base, engine, get_db
from models import User, Job
from schemas import SolveRequest
from auth import router as auth_router, SECRET_KEY, ALGORITHM
from worker import job_queue, queue_job, process_jobs, progress_channels, running_tasks

app = FastAPI()
app.include_router(auth_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], allow_credentials=True,
    allow_methods=["*"], allow_headers=["*"],
)

@app.on_event("startup")
async def on_startup():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    asyncio.create_task(process_jobs())

async def get_current_user(request: Request, db: AsyncSession = Depends(get_db)):
    auth = request.headers.get("Authorization")
    if not auth or not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing token")
    token = auth.split(" ")[1]
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username = payload.get("sub")
        if not username:
            raise HTTPException(status_code=401, detail="Invalid token")
        res = await db.execute(select(User).where(User.login == username))
        user = res.scalar()
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        return user
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")


async def get_current_user_optional(request: Request, db: AsyncSession = Depends(get_db)) -> User | None:
    auth = request.headers.get("Authorization")
    if not auth or not auth.startswith("Bearer "):
        return None

    token = auth.split(" ")[1]
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username = payload.get("sub")
        if not username:
            return None

        res = await db.execute(select(User).where(User.login == username))
        user = res.scalar()
        if not user:
            return None
        return user
    except JWTError:
        return None


@app.post("/api/solve")
async def solve_system(req: SolveRequest, user: User | None = Depends(get_current_user_optional), db: AsyncSession = Depends(get_db)):
    user_id = None

    if user is None:
        if req.n > 500:
            raise HTTPException(
                status_code=403,
                detail="Незареєстровані користувачі можуть розв'язувати матриці розміром до 500x500. Будь ласка, зареєструйтесь для більших завдань."
            )
        user_id = None

    else:
        if req.n > 2000:
            raise HTTPException(
                status_code=403,
                detail="Максимальний розмір матриці для зареєстрованих користувачів - 2000x2000."
            )

        one_hour_ago = datetime.datetime.utcnow() - datetime.timedelta(hours=1)

        count_query = select(func.count(Job.id)).where(
            Job.user_id == user.id,
            Job.created_at >= one_hour_ago
        )
        count_res = await db.execute(count_query)
        job_count = count_res.scalar_one_or_none() or 0

        if job_count >= 5:
            raise HTTPException(
                status_code=429,
                detail="Перевищено ліміт: 5 завдань на годину. Спробуйте пізніше."
            )

        user_id = user.id

    job = Job(user_id=user_id, n=req.n, matrix=req.A, vector=req.b)
    db.add(job)
    await db.commit()

    await queue_job(job.id)
    return {"jobId": job.id}


@app.get("/api/history")
async def history(user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(Job).where(Job.user_id == user.id).order_by(Job.created_at.desc()))
    jobs = res.scalars().all()
    return [{"jobId": j.id, "status": j.status, "created_at": j.created_at, "finished_at": j.finished_at} for j in jobs]


@app.get("/api/result/{job_id}")
async def get_result(job_id: str, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(Job).where(Job.id == job_id and Job.user_id == user.id))
    job = res.scalar()
    if not job:
        raise HTTPException(status_code=404, detail="Not found")
    return {"status": job.status, "result": job.result}


@app.get("/api/progress/{job_id}")
async def progress(job_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    if job_id not in progress_channels:
        progress_channels[job_id] = asyncio.Queue()

    async def event_stream():
        job_finished = False

        try:
            res = await db.execute(select(Job).where(Job.id == job_id))
            job = res.scalar()

            if job:
                initial_data = {
                    "status": job.status,
                    "matrix": job.matrix,
                    "vector": job.vector
                }

                if job.status == "completed":
                    initial_data["result"] = job.result
                    initial_data["progress"] = 100
                elif job.status == "failed":
                    if isinstance(job.result, dict) and 'error' in job.result:
                        initial_data["error"] = job.result.get('error')
                    else:
                        initial_data["error"] = str(job.result)

                yield {"event": "message", "data": json.dumps(initial_data)}
            else:
                err_data = {"status": "failed", "error": "Job not found"}
                job_finished = True
                yield {"event": "message", "data": json.dumps(err_data)}

        except Exception as e:
            err_data = {"status": "failed", "error": f"DB error: {str(e)}"}
            job_finished = True
            yield {"event": "message", "data": json.dumps(err_data)}

        if job_finished:
            return

        queue = progress_channels[job_id]
        try:
            while True:
                if await request.is_disconnected():
                    break

                try:
                    data = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield {"event": "message", "data": json.dumps(data)}

                    status = data.get("status")
                    if status in ["completed", "failed", "cancelled"]:
                        break
                except asyncio.TimeoutError:
                    pass
        finally:
            pass

    return EventSourceResponse(event_stream())


@app.delete("/api/cancel/{job_id}")
async def cancel_job(job_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(Job).where(Job.id == job_id))
    job = res.scalar()

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if job.user_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    if job.status not in ["running"]:
        raise HTTPException(status_code=400, detail=f"Job is already {job.status}")

    task = running_tasks.get(job_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not actively running or already finished")

    try:
        task.cancel()
        return {"message": "Cancellation request sent"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to cancel task: {e}")