"""A thinking level the picker shows is the level the engine sends.

The picker's lists (modelEfforts in app/models.ts) and the engine's tables (hermes/agent/reasoning_effort.py
and the supplier profiles) are written apart, so a new model can get a level in one and not the other. This
runs each newest model through both. The engine is read from hermes/, the source the picker sits beside.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ['HERMES_HOME'] = tempfile.mkdtemp(prefix='ghidorah-effort-levels-')
sys.path[:0] = [str(ROOT / 'backend'), str(ROOT / 'hermes')]

MODELS = [
    'api:gemini:gemini-4-carbon', 'api:gemini:gemini-4-neon', 'api:gemini:gemini-4-hydrogen', 'api:gemini:gemini-helium',
    'api:gemini:gemini-4-argon', 'api:vertex:gemini-4-neon', 'api:gemini:gemini-3.1-pro-preview',
    'api:gemini:gemini-3-pro-preview', 'api:gemini:gemini-3-flash-preview',
    'api:zai:glm-5.4', 'api:zai:glm-5.3', 'api:zai:glm-5.2',
    'api:mistral:mistral-large-4', 'api:mistral:mistral-large-latest', 'api:alibaba:qwen4-max',
    'api:kimi-coding:kimi-k3.1-pro', 'api:xai:grok-4.7', 'api:xai:grok-4.6',
    'gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6-luna', 'gpt-5.6',
]


def picker_levels():
    script = ("import('./app/models.ts').then(m=>console.log(JSON.stringify(Object.fromEntries("
              "JSON.parse(process.argv[1]).map(id=>[id,Object.keys(m.modelEfforts(id))])))))")
    out = subprocess.run(['node', '--import', 'tsx', '-e', script, json.dumps(MODELS)], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def engine_level(model, level):
    """The level the engine puts on the request for this model when the picker's level is chosen."""
    import model_tools  # noqa: F401  (registers the supplier profiles)
    import providers
    import provider_profiles
    from agent.transports.chat_completions import _build_gemini_thinking_config
    from agent.transports.codex import _resolve_reasoning
    provider_profiles.install()
    config = {'enabled': True, 'effort': level}
    if not model.startswith('api:'):
        return _resolve_reasoning(model, {'is_codex_backend': True, 'reasoning_config': config})[0]
    _, supplier, wire = model.split(':', 2)
    if supplier in ('gemini', 'vertex'):
        return (_build_gemini_thinking_config(wire, config) or {}).get('thinkingLevel')
    if supplier == 'xai':
        return _resolve_reasoning(wire, {'is_xai_responses': True, 'reasoning_config': config})[0]
    base_url = 'https://api.z.ai/api/paas/v4' if supplier == 'zai' else None
    _, top_level = providers.get_provider_profile(supplier).build_api_kwargs_extras(reasoning_config=config, model=wire, base_url=base_url)
    return top_level.get('reasoning_effort')


class EffortLevelsMatch(unittest.TestCase):
    def test_every_level_shown_is_the_level_sent(self):
        shown = picker_levels()
        self.assertEqual(sorted(shown), sorted(MODELS))
        for model, levels in shown.items():
            self.assertGreater(len(levels), 1, model + ' shows one switch, not levels')
            for level in levels:
                with self.subTest(model=model, level=level):
                    self.assertEqual(engine_level(model, level), level)


if __name__ == '__main__': unittest.main()
