"""Pydantic v2 request and response schemas for FinAgent Studio REST API."""

import re
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, value: str) -> str:
        if not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
            raise ValueError("Password must be at least 8 characters and include a letter and a digit")
        return value


class UserOut(BaseModel):
    id: str
    email: str
    role: Literal["user", "admin"]
    created_at: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ToolStepOut(BaseModel):
    call: str
    obs: str
    ok: bool


class TokenInfoOut(BaseModel):
    token_id: int
    token: str
    display: str


class TopKCandidateOut(BaseModel):
    rank: int
    token_id: int
    token: str
    display: str
    prob: float
    logit: float
    selected: bool


class TokenTraceStepOut(BaseModel):
    step_index: int
    position: int
    kind: Literal["model", "tool_injection"]
    segment: str
    chosen_id: Optional[int] = None
    chosen_token: Optional[str] = None
    chosen_display: Optional[str] = None
    chosen_prob: Optional[float] = None
    entropy: Optional[float] = None
    other_prob: Optional[float] = None
    top_k: Optional[List[TopKCandidateOut]] = None
    tool_call: Optional[str] = None
    tool_obs: Optional[str] = None
    tool_ok: Optional[bool] = None
    injected_tokens: Optional[List[TokenInfoOut]] = None


class PredictRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=500)
    return_attn: bool = False
    return_token_trace: bool = True
    model_version: Optional[Literal["v2_11.5M", "v1_3.7M"]] = None


class PredictResponse(BaseModel):
    id: str
    prompt: str
    model_version: str
    architecture: Optional[Dict[str, float | int]] = None
    predicted_category: str
    steps: List[ToolStepOut]
    final_answer: str
    confidence: float
    ood_flag: bool
    ood_zscore: float = 0.0
    latency_ms: float
    raw_text: str
    tokens: Optional[List[str]] = None
    attention_matrix: Optional[List[List[List[float]]]] = None
    prompt_tokens: Optional[List[TokenInfoOut]] = None
    token_trace: Optional[List[TokenTraceStepOut]] = None
    user_verdict: Optional[Literal["true", "false"]] = None
    created_at: str


class VisualizeResponse(BaseModel):
    prompt: str
    model_version: str
    architecture: Optional[Dict[str, float | int]] = None
    predicted_category: str
    steps: List[ToolStepOut]
    final_answer: str
    confidence: float
    ood_flag: bool
    ood_zscore: float = 0.0
    latency_ms: float
    raw_text: str
    tokens: Optional[List[str]] = None
    attention_matrix: Optional[List[List[List[float]]]] = None
    prompt_tokens: List[TokenInfoOut]
    token_trace: List[TokenTraceStepOut]


class PredictionRecordOut(BaseModel):
    id: str
    user_id: str
    user_email: str
    prompt: str
    predicted_category: str
    steps: List[ToolStepOut]
    final_answer: str
    confidence: float
    ood_flag: bool
    ood_zscore: float = 0.0
    model_version: str
    latency_ms: float
    note: str = ""
    tags: List[str] = Field(default_factory=list)
    bookmarked: bool = False
    user_verdict: Optional[Literal["true", "false"]] = None
    created_at: str


class PredictionUpdateRequest(BaseModel):
    note: Optional[str] = Field(default=None, max_length=1000)
    tags: Optional[List[str]] = None
    bookmarked: Optional[bool] = None
    user_verdict: Optional[Literal["true", "false"]] = None


class RoleUpdateRequest(BaseModel):
    role: Literal["user", "admin"]


class ModelReloadRequest(BaseModel):
    version: Literal["v2_11.5M", "v1_3.7M"]
