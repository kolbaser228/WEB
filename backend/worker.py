import asyncio
import datetime
import json
import functools
from sqlalchemy.future import select
from database import SessionLocal
from models import Job
from gauss_solver import gauss_elimination

job_queue = asyncio.Queue()
progress_channels = {}
running_tasks = {}


async def queue_job(job_id: str):
    await job_queue.put(job_id)


def _task_done_callback(job_id: str, task: asyncio.Task):
    running_tasks.pop(job_id, None)
    progress_channels.pop(job_id, None)
    try:
        task.result()
    except asyncio.CancelledError:
        print(f"Задача {job_id} завершена (скасована).")
    except Exception as e:
        print(f"Задача {job_id} завершена з помилкою: {e}")
    else:
        print(f"Задача {job_id} завершена успішно.")


async def process_jobs():
    while True:
        job_id = await job_queue.get()
        if job_id in running_tasks:
            print(f"Задача {job_id} вже виконується.")
            continue

        try:
            task = asyncio.create_task(run_job(job_id))
            running_tasks[job_id] = task
            task.add_done_callback(
                functools.partial(_task_done_callback, job_id)
            )
        except Exception as e:
            print(f"Помилка створення задачі {job_id}: {e}")


async def run_job(job_id: str):
    loop = asyncio.get_running_loop()

    async with SessionLocal() as db:
        res = await db.execute(select(Job).where(Job.id == job_id))
        job = res.scalar()
        if not job:
            return
        job.status = "running"
        await db.commit()

        ch_start = progress_channels.get(job_id)
        if ch_start:
            await ch_start.put({"status": "running", "progress": 0})

    def progress(p):
        ch = progress_channels.get(job_id)
        if ch:
            asyncio.run_coroutine_threadsafe(
                ch.put({"status": "running", "progress": round(p, 1)}),
                loop
            )

    try:
        result = await asyncio.to_thread(
            gauss_elimination,
            job.matrix.copy(),
            job.vector.copy(),
            progress_callback=progress
        )

        async with SessionLocal() as db:
            job = await db.get(Job, job_id)
            if job:
                job.result = result
                job.status = "completed"
                job.finished_at = datetime.datetime.utcnow()
                await db.commit()

        ch = progress_channels.get(job_id)
        if ch:
            await ch.put({"status": "completed", "result": result})

    except asyncio.CancelledError:
        print(f"Скасування задачі {job_id}...")
        async with SessionLocal() as db:
            job = await db.get(Job, job_id)
            if job and job.status == "running":
                job.status = "cancelled"
                job.finished_at = datetime.datetime.utcnow()
                await db.commit()

        ch = progress_channels.get(job_id)
        if ch:
            await ch.put({"status": "cancelled"})
        raise

    except Exception as e:
        error_message = str(e)
        async with SessionLocal() as db:
            job = await db.get(Job, job_id)
            if job:
                job.status = "failed"
                job.result = {"error": error_message}
                job.finished_at = datetime.datetime.utcnow()
                await db.commit()

        ch = progress_channels.get(job_id)
        if ch:
            await ch.put({"status": "failed", "error": error_message})