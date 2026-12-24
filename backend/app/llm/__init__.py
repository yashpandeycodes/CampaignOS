"""Grounded LLM explanation interface for CampaignOS."""

from .interface import PredictionExplanation, PredictionInput, PredictionExplainer
from .mock_explainer import MockPredictionExplainer

__all__ = [
    "PredictionExplanation",
    "PredictionInput",
    "PredictionExplainer",
    "MockPredictionExplainer",
]
