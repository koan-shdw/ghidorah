"""Thinking levels for the models that arrived after the last pass: Gemini 4 (Carbon, Neon,
Hydrogen, Helium), Gemini 3.1 Pro, Grok 4.7, Mistral Large 4 and Qwen4.

Each expected value is the maker's own published list (read 2026-12-26); nothing here goes live.
"""

from __future__ import annotations

import pytest

from agent import reasoning_effort as re_
from agent.model_metadata import DEFAULT_CONTEXT_LENGTHS, grok_accepts_xhigh, is_grok_46_family
from agent.transports.chat_completions import _build_gemini_thinking_config
from agent.transports.codex import _resolve_reasoning

LADDER = ("minimal", "low", "medium", "high", "xhigh", "max")


def _gemini_level(model: str, effort: str):
    config = _build_gemini_thinking_config(model, {"enabled": True, "effort": effort})
    return (config or {}).get("thinkingLevel")


class TestGemini4ThinkingLevels:
    def test_carbon_takes_low_medium_high(self):
        sent = [_gemini_level("gemini-4-carbon", effort) for effort in LADDER]
        assert sent == ["low", "low", "medium", "high", "high", "high"]

    def test_neon_and_hydrogen_add_xhigh_and_never_send_minimal(self):
        for model in ("gemini-4-neon", "gemini-4-hydrogen", "google/gemini-4-neon-preview"):
            sent = [_gemini_level(model, effort) for effort in LADDER]
            assert sent == ["low", "low", "medium", "high", "xhigh", "xhigh"], model

    def test_helium_takes_minimal_to_xhigh(self):
        sent = [_gemini_level("gemini-helium", effort) for effort in LADDER]
        assert sent == ["minimal", "low", "medium", "high", "xhigh", "xhigh"]

    def test_another_gemini_4_model_takes_the_three_every_one_accepts(self):
        assert re_.gemini4_thinking_levels("gemini-4-argon") == re_.GEMINI4_EFFORTS
        assert _gemini_level("gemini-4-argon", "xhigh") == "high"

    def test_live_and_older_models_get_no_gemini_4_level(self):
        for model in ("gemini-4-neon-live", "gemini-2.5-pro", "gemini-3-pro-preview", "gemma-4", None):
            assert re_.gemini4_thinking_levels(model) is None, model
        assert _gemini_level("gemini-2.5-pro", "high") is None

    def test_switching_thinking_off_sends_no_level_and_no_budget(self):
        """A thinking budget on Gemini 4 Neon is a 400 (Google's Gemini 4 guide)."""
        for effort_config in ({"enabled": False}, {"enabled": True, "effort": "none"}):
            assert _build_gemini_thinking_config("gemini-4-neon", effort_config) == {"includeThoughts": False}

    def test_gemini_3_1_pro_gains_medium_while_3_pro_stays_low_high(self):
        assert [_gemini_level("gemini-3.1-pro-preview", effort) for effort in LADDER] == [
            "low", "low", "medium", "high", "high", "high"]
        assert [_gemini_level("gemini-3-pro-preview", effort) for effort in ("low", "medium", "high")] == [
            "low", "low", "high"]


class TestGrok47:
    def _sent(self, model: str, effort: str):
        return _resolve_reasoning(model, {"is_xai_responses": True, "reasoning_config": {"enabled": True, "effort": effort}})

    def test_grok_4_7_sends_xhigh_and_older_grok_stops_at_high(self):
        assert self._sent("grok-4.7", "xhigh") == ("xhigh", True)
        assert self._sent("grok-4.6", "xhigh") == ("xhigh", True)
        assert self._sent("grok-4.5", "xhigh") == ("high", True)

    def test_grok_4_7_is_not_given_the_4_6_fast_mode(self):
        assert grok_accepts_xhigh("grok-4.7") and grok_accepts_xhigh("x-ai/grok-4.7")
        assert not grok_accepts_xhigh("grok-4.5")
        assert not is_grok_46_family("grok-4.7")

    def test_grok_4_7_context_window(self):
        assert DEFAULT_CONTEXT_LENGTHS["grok-4.7"] == 500000


class TestMistralLarge4:
    def test_only_large_4_names_take_a_level(self):
        for model in ("mistral-large-4", "mistral-large-4-0", "mistral-large-latest", "mistralai/mistral-large-4"):
            assert re_.mistral_supported_efforts(model) == ("low", "medium", "high"), model
        for model in ("mistral-large-2411", "mistral-small-4", "mistral-medium-3.5", "codestral-latest", None):
            assert re_.mistral_supported_efforts(model) is None, model

    def test_levels_large_4_rejects_are_clamped_down(self):
        sent = [re_.clamp_effort(effort, re_.MISTRAL_LARGE4_EFFORTS) for effort in LADDER]
        assert sent == ["low", "low", "medium", "high", "high", "high"]


@pytest.fixture
def alibaba_profile():
    import model_tools  # noqa: F401  (plugin discovery registers the profile)
    import providers

    profile = providers.get_provider_profile("alibaba")
    assert profile is not None
    return profile


class TestQwen4:
    def test_qwen4_levels_follow_alibabas_own_mapping(self, alibaba_profile):
        sent = []
        for effort in LADDER:
            extra_body, top_level = alibaba_profile.build_api_kwargs_extras(
                reasoning_config={"enabled": True, "effort": effort}, model="qwen4-max")
            assert extra_body == {}
            sent.append(top_level["reasoning_effort"])
        assert sent == ["low", "low", "high", "high", "xhigh", "xhigh"]

    def test_switching_thinking_off_sends_enable_thinking_false(self, alibaba_profile):
        for config in ({"enabled": False}, {"enabled": True, "effort": "none"}):
            assert alibaba_profile.build_api_kwargs_extras(reasoning_config=config, model="qwen4-max") == (
                {"enable_thinking": False}, {})

    def test_no_preference_and_other_models_send_nothing(self, alibaba_profile):
        assert alibaba_profile.build_api_kwargs_extras(reasoning_config=None, model="qwen4-max") == ({}, {})
        for model in ("qwen3-max", "qwen-plus", "deepseek-v4-pro", None):
            assert alibaba_profile.build_api_kwargs_extras(
                reasoning_config={"enabled": True, "effort": "high"}, model=model) == ({}, {}), model

    def test_every_alibaba_address_shares_the_rule(self):
        import model_tools  # noqa: F401
        import providers

        for name in ("alibaba-cn", "alibaba-token-plan", "alibaba-token-plan-cn"):
            _, top_level = providers.get_provider_profile(name).build_api_kwargs_extras(
                reasoning_config={"enabled": True, "effort": "medium"}, model="qwen4-max")
            assert top_level == {"reasoning_effort": "high"}, name
