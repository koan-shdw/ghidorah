"""Keep Google's structured quota refusals separate from prepaid-credit errors, and tell their limits apart.

A limit Google names as per minute is waited out inside the reply and saves nothing (provider_access.py turns
Google's RetryInfo into the Retry-After the engine's backoff honours). Any other limit is saved as a block that the
app ends at Google's daily refill when Google names it per day, or after a growing wait when Google names neither
(app/availability.ts, `geminiLimit`). Koan 2026-12-09."""
import re


def _violations(body):
    """The Gemini API's QuotaFailure violations in a RESOURCE_EXHAUSTED body; [] when it is not one."""
    error = body.get('error') if isinstance(body, dict) else None
    if not isinstance(error, dict) or error.get('status') != 'RESOURCE_EXHAUSTED':
        return []
    details = error.get('details')
    if not isinstance(details, list):
        return []
    violations = []
    for detail in details:
        if isinstance(detail, dict) and detail.get('@type') == 'type.googleapis.com/google.rpc.QuotaFailure':
            items = detail.get('violations')
            if isinstance(items, list):
                violations.extend(item for item in items if isinstance(item, dict) and
                                  str(item.get('quotaMetric', '')).startswith('generativelanguage.googleapis.com/'))
    return violations


def _window(violation):
    """'day' or 'minute' when the violation's quotaId names its window
    (GenerateRequestsPerDayPerProjectPerModel-FreeTier), else None."""
    quota = str(violation.get('quotaId') or '')
    return 'day' if 'PerDay' in quota else 'minute' if 'PerMinute' in quota else None


def retry_delay(body):
    """Seconds from Google's RetryInfo detail ("retryDelay": "35s"), or None."""
    error = body.get('error') if isinstance(body, dict) else None
    details = error.get('details') if isinstance(error, dict) else None
    for detail in details if isinstance(details, list) else []:
        if isinstance(detail, dict) and detail.get('@type') == 'type.googleapis.com/google.rpc.RetryInfo':
            match = re.fullmatch(r'(\d+(?:\.\d+)?)s', str(detail.get('retryDelay') or '').strip())
            if match and float(match[1]) > 0:
                return float(match[1])
    return None


def per_minute(body):
    """Every violation is a per-minute limit: the same request goes through within a minute."""
    violations = _violations(body)
    return bool(violations) and all(_window(item) == 'minute' for item in violations)


def refusal(body, model):
    """The block to save for a quota refusal; None for a per-minute limit or anything that is not a quota refusal."""
    violations = _violations(body)
    if not violations or all(_window(item) == 'minute' for item in violations):
        return None
    model_scoped = all(isinstance(item.get('quotaDimensions'), dict) and
                       isinstance(item['quotaDimensions'].get('model'), str) and
                       bool(item['quotaDimensions']['model']) for item in violations)
    surface = dict(provider='gemini', model=model, layer='provider',
                   code='model_quota_exhausted' if model_scoped else 'quota_exhausted',
                   window='day' if any(_window(item) == 'day' for item in violations) else 'unknown')
    # RetryInfo is a minimum retry delay, not proof of a reset: it only starts an unnamed limit's growing wait.
    if surface['window'] == 'unknown' and (delay := retry_delay(body)) is not None:
        surface['retry_after'] = delay
    return surface


def classify(error, *, status_code, error_code, model='', **kwargs):
    if status_code != 429:
        return None
    response = getattr(error, 'response', None)
    try:
        body = response.json() if response is not None else None
    except (ValueError, RuntimeError):
        body = None
    if error_code == 'trismegistus_quota_exhausted' or refusal(body, model):
        return dict(reason='rate_limit', retryable=False, should_rotate_credential=False, should_fallback=False)
    if per_minute(body):
        # The same request again after Google's delay; the key and the model are fine.
        return dict(reason='rate_limit', retryable=True, should_rotate_credential=False, should_fallback=False)
