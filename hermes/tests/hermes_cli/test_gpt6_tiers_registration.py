"""Behavior contracts for the GPT-6 Sol/Terra/Luna registration (the 5.6 tier successors).

Invariant tests only, no list snapshots. They pin what would silently regress:

1. `/model gpt` still lands on the flagship: Astra outranks Sol, Sol outranks
   Terra/Luna, and every GPT-6 tier outranks its 5.6 predecessor.
2. The Codex OAuth `-900k` opt-in machinery treats the gpt-6 tiers exactly like
   the 5.6 ones: picker synthesis, dated snapshots, wire stripping, the
   compaction auto-raise on the base slug (and not on the variant), and the
   gpt-5.6 effort ladder (``max`` allowed).
"""


from agent.auxiliary_client import _compression_threshold_for_model
from agent.model_metadata import (
    _verified_codex_ctx_for_slug,
    is_codex_900k_base,
    strip_codex_context_variant_suffix,
)
from agent.reasoning_effort import CODEX_GPT56_EFFORTS, codex_supported_efforts
from hermes_cli.codex_models import _finalize_codex_models
from hermes_cli.model_switch import _model_sort_key

GPT6_TIERS = ("gpt-6-sol", "gpt-6-luna")  # terra: never published by OpenAI, not on OpenRouter/Codex (2026-09-22)


def test_model_gpt_resolves_flagship_across_gpt6_tiers():
    models = ["gpt-6-luna", "gpt-5.6-sol", "gpt-6-sol", "gpt-6-astra"]
    models.sort(key=lambda m: _model_sort_key(m, "gpt"))
    assert models[:2] == ["gpt-6-astra", "gpt-6-sol"]
    assert models.index("gpt-6-luna") < models.index("gpt-5.6-sol")


def test_gpt6_tiers_share_the_codex_900k_contract_with_56():
    ids = _finalize_codex_models(["gpt-5.5"])  # forward-compat synthesizes the tiers from 5.5
    for base in GPT6_TIERS:
        assert ids.index(f"{base}-900k") == ids.index(base) + 1, base
        assert f"{base}-pro-900k" not in ids
        assert is_codex_900k_base(f"{base}-2026-09-22"), base  # dated snapshots inherit eligibility
        assert strip_codex_context_variant_suffix(f"openai/{base}-900k") == f"openai/{base}"
        assert _verified_codex_ctx_for_slug(f"{base}-900k") == _verified_codex_ctx_for_slug("gpt-5.6-sol-900k")
        assert _compression_threshold_for_model(base, provider="openai-codex") == \
            _compression_threshold_for_model("gpt-5.6-sol", provider="openai-codex")
        assert _compression_threshold_for_model(f"{base}-900k", provider="openai-codex") is None
        assert codex_supported_efforts(f"openai/{base}") == CODEX_GPT56_EFFORTS


# The point releases (gpt-6.3-astra, gpt-6.2-sol, gpt-6.1-sol, gpt-6.1-terra) take their tier's rules. Before
# this they matched no name and ran on the gpt-5.5 rules.

def test_point_releases_are_read_as_their_tier():
    from agent.reasoning_effort import gpt6_tier, is_astra_model

    assert gpt6_tier("openai/gpt-6.2-sol-pro") == ("sol", 2, "pro")
    assert gpt6_tier("gpt-6-astra") == ("astra", 0, "")
    assert gpt6_tier("gpt-6.1-terra") == ("terra", 1, "")
    for other in ("gpt-5.6-sol", "gpt-6", "gpt-6-solar", "gpt-60-sol", "gpt-6.x-sol", ""):
        assert gpt6_tier(other) is None, other
    for astra in ("gpt-6-astra", "gpt-6-astra-900k", "gpt-6.3-astra", "openai/gpt-6.3-astra"):
        assert is_astra_model(astra), astra
    for other in ("gpt-6-astra-pro", "gpt-6.3-astra-pro", "gpt-6-astra-fast", "gpt-6.2-sol", "astra"):
        assert not is_astra_model(other), other


def test_point_release_effort_levels():
    from agent.reasoning_effort import CODEX_ASTRA_EFFORTS, CODEX_LEGACY_EFFORTS
    from agent.transports.codex import _codex_efforts_for_route, _sanitize_astra_request_kwargs

    assert codex_supported_efforts("gpt-6.3-astra") == CODEX_ASTRA_EFFORTS
    # The Sol point releases take low..max only (their model pages); gpt-6-sol and gpt-6.1-terra accept "none".
    assert codex_supported_efforts("gpt-6.2-sol") == CODEX_ASTRA_EFFORTS
    assert codex_supported_efforts("gpt-6.1-sol") == CODEX_ASTRA_EFFORTS
    assert codex_supported_efforts("gpt-6.1-terra") == CODEX_GPT56_EFFORTS
    assert codex_supported_efforts("gpt-6-sol") == CODEX_GPT56_EFFORTS
    assert codex_supported_efforts("gpt-6-astra-pro") == CODEX_LEGACY_EFFORTS  # unchanged
    assert _codex_efforts_for_route("gpt-6.3-astra", None, is_codex_backend=True) == CODEX_ASTRA_EFFORTS
    # On the official API the Astra contract applies to the point release too.
    kwargs = {"reasoning": {"effort": "none"}, "temperature": 0.2, "prompt_cache_retention": "24h"}
    _sanitize_astra_request_kwargs(kwargs, "gpt-6.3-astra", "https://api.openai.com/v1")
    assert kwargs == {"reasoning": {"effort": "low"}}


def test_point_release_context_pricing_and_metadata():
    from agent.model_metadata import (
        DEFAULT_CONTEXT_LENGTHS, _longest_key_match, _resolve_codex_oauth_context_length_with_source,
    )
    from agent.models_dev import _builtin_model_metadata
    from agent.usage_pricing import _OFFICIAL_DOCS_PRICING

    for slug in ("gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.1-sol", "gpt-6.1-terra"):
        assert _longest_key_match(DEFAULT_CONTEXT_LENGTHS, slug) == (slug, 1_050_000), slug
        assert _resolve_codex_oauth_context_length_with_source(slug) == (272_000, "fallback"), slug
        assert _compression_threshold_for_model(slug, provider="openai-codex") == \
            _compression_threshold_for_model("gpt-5.6-sol", provider="openai-codex"), slug
        assert "image" in _builtin_model_metadata("openai", slug)["modalities"]["input"], slug
        assert ("openai", slug) in _OFFICIAL_DOCS_PRICING, slug
        # Not probed live on Codex, so no -900k variant is offered for them.
        assert not is_codex_900k_base(slug), slug
    astra = _OFFICIAL_DOCS_PRICING[("openai", "gpt-6.3-astra")]
    assert (str(astra.input_cost_per_million), str(astra.output_cost_per_million)) == ("8.00", "40.00")


