from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from passlib.hash import bcrypt
from passlib.context import CryptContext
from jose import jwt
import datetime

from database import get_db
from models import User
from schemas import UserCreate, TokenResponse
import os
from dotenv import load_dotenv

load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY")
ALGORITHM = os.getenv("ALGORITHM")

pwd_context = CryptContext(
    schemes=["bcrypt"],
    deprecated="auto"
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

@router.post("/register", response_model=None)
async def register(user: UserCreate, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(User).where(User.login == user.login))
    if res.scalar():
        raise HTTPException(status_code=400, detail="User already exists")
    new_user = User(login=user.login, password_hash=pwd_context.hash(user.password))
    db.add(new_user)
    await db.commit()
    return {"status": "ok"}

@router.post("/login", response_model=TokenResponse)
async def login(user: UserCreate, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(User).where(User.login == user.login))
    db_user = res.scalar()
    if not db_user or not bcrypt.verify(user.password, db_user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    token = jwt.encode(
        {
            "sub": db_user.login,
            "exp": datetime.datetime.utcnow() + datetime.timedelta(hours=4)
        },
        SECRET_KEY, algorithm=ALGORITHM
    )
    return {"token": token}