from pydantic import BaseModel, Field


class BoundingBox(BaseModel):
    x1: float = Field(ge=0)
    y1: float = Field(ge=0)
    x2: float = Field(ge=0)
    y2: float = Field(ge=0)


class Detection(BaseModel):
    label: str
    category: str
    severity: str
    confidence: float = Field(ge=0, le=1)
    box: BoundingBox


class DetectionResponse(BaseModel):
    category: str
    severity: str
    confidence: float = Field(ge=0, le=1)
    summary: str
    detections: list[Detection]
