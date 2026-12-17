from datetime import datetime
from typing import Dict, List, Literal

from pydantic import BaseModel, ConfigDict, Field
from schemas.user import ProfileDisplay


class GameHistoryEntry(BaseModel):
    date: str
    won: bool
    points: int
    attempts: int
    target_name: str

    model_config = ConfigDict(from_attributes=True)


class GameStatistics(BaseModel):
    points: int
    wins: int
    games_played: int
    completed_games: int
    win_rate: float
    streak: int
    best_streak: int
    average_points: float
    average_winning_guesses: float
    history: List[GameHistoryEntry]

    model_config = ConfigDict(from_attributes=True)


class MapQuizHistoryEntry(BaseModel):
    date: str
    score: int
    total_rounds: int
    won: bool
    points: int
    elapsed_seconds: int | None = None

    model_config = ConfigDict(from_attributes=True)


class MapQuizStatistics(BaseModel):
    points: int
    wins: int
    games_played: int
    completed_games: int
    win_rate: float
    streak: int
    best_streak: int
    average_points: float
    average_score: float
    best_score: int
    perfect_games: int
    total_rounds: int
    history: List[MapQuizHistoryEntry]

    model_config = ConfigDict(from_attributes=True)


class FriendMatchHistoryEntry(BaseModel):
    id: str
    finished_at: datetime
    mode: str
    outcome: Literal["won", "lost", "draw"]

    model_config = ConfigDict(from_attributes=True)


class FriendMatchStatistics(BaseModel):
    games_played: int
    wins: int
    losses: int
    draws: int
    win_rate: float
    history: List[FriendMatchHistoryEntry]

    model_config = ConfigDict(from_attributes=True)


class UserProfileStatistics(BaseModel):
    user: ProfileDisplay
    countrydle: GameStatistics
    powiatdle: GameStatistics
    us_statedle: GameStatistics
    wojewodztwodle: GameStatistics
    flagdle: GameStatistics
    europe: GameStatistics
    asia: GameStatistics
    africa: GameStatistics
    americas: GameStatistics
    friend_matches: FriendMatchStatistics
    map_quizzes: Dict[str, MapQuizStatistics] = Field(default_factory=dict)

    model_config = ConfigDict(from_attributes=True)
