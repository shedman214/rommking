from datetime import date

from pydantic import BaseModel


class RACommunityContribution(BaseModel):
    user_id: int
    username: str
    unlocks: int


class RACommunityChallenge(BaseModel):
    start: date
    end: date
    goal: int
    earned: int
    contributors: list[RACommunityContribution]


class RACommunityChallenges(BaseModel):
    sharing_players: int
    weekly: RACommunityChallenge
    monthly: RACommunityChallenge
