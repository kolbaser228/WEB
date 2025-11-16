from pydantic import BaseModel
from typing import List, Optional
import datetime


class UserCreate(BaseModel):
    login: str
    password: str


class TokenResponse(BaseModel):
    token: str


class SolveRequest(BaseModel):
    n: int
    A: List[List[float]]
    b: List[float]


class JobOut(BaseModel):
    id: str
    status: str
    created_at: datetime.datetime
    finished_at: Optional[datetime.datetime] = None