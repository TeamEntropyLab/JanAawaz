"""Request bodies. Field names match what the frontend sends."""
from typing import Literal, Optional

from pydantic import BaseModel, Field


class Phone(BaseModel):
    phone: str = Field(max_length=20)


class Verify(Phone):
    code: str = Field(min_length=1, max_length=10)


class Passcode(BaseModel):
    passcode: str = Field(min_length=1, max_length=200)


class DemoOfficerLogin(BaseModel):
    username: str


class Draft(BaseModel):
    transcript: str = Field(max_length=5000)
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lng: Optional[float] = Field(None, ge=-180, le=180)


class Complaint(Draft):
    original_transcript: Optional[str] = Field(None, max_length=5000)
    pending_processing: bool = False
    address: str = Field("", max_length=200)
    municipality: str = Field("", max_length=200)
    ward: str = Field("", max_length=20)
    duplicate_choice: Optional[Literal["same", "different"]] = None
    duplicate_of: Optional[str] = Field(None, max_length=20)
    audio_key: Optional[str] = Field(None, max_length=120)
    photo_ids: list[str] = Field(default_factory=list, max_length=3)
    location_source: Literal["gps", "map_pin"] = "map_pin"


class Merge(BaseModel):
    target_group_id: str


class Status(BaseModel):
    status: str
    note: str = Field("", max_length=300)


class Keyword(BaseModel):
    word: str = Field(max_length=60)
    category: str
    severity: int
