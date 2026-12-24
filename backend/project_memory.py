"""Private app operation: profile identity comes from main, never tool arguments."""
import json
from pathlib import Path
import re
import time


def _profile_home(root, profile):
    if not isinstance(profile, str) or not re.fullmatch(r'p-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', profile):
        raise ValueError('Invalid project identity')
    root = Path(root).resolve(strict=True)
    home = root / 'profiles' / profile
    if not home.is_dir() or home.resolve() != home:
        raise ValueError('Project memory is unavailable')
    return home


def _refuse_links(home):
    """Reject links/junctions into another profile before Hermes opens any file. Call with the profile's home
    in force: the shared folders its memory-dirs.json names (an app's memory, the user's) are checked too."""
    from tools.memory_tool import shared_memory_dir
    memories = home / 'memories'
    items = [home / 'config.yaml', home / 'memory-dirs.json', memories, *memories.glob('*')]
    for target in ('memory', 'user'):
        shared = shared_memory_dir(target)
        if shared is not None:
            items += [shared.parent, shared, *shared.glob('*')]
    for item in items:
        if item.resolve() != item or item.is_symlink() or item.is_junction():
            raise ValueError('Linked project memory is unavailable')


def _entries(store, target):
    """The entries as Hermes would put them in a prompt (a blocked entry shows as its notice), without its header."""
    block = store.format_for_system_prompt(target) if store.target_enabled(target) else None
    return block.split('\n', 3)[3] if block and block.count('\n') >= 3 else ''


def _adopt():
    """Move what a chat saved on its own into its app's memory, which every chat of the app reads. Entries are
    added after the ones already there, once each. The chat's own file is kept beside it under a new name, so
    nothing is lost and nothing moves twice. What chats saved about the user stays where it is: those notes were
    written for one chat each, and the layer every chat reads is filled by the user's own word."""
    from tools.memory_tool import get_memory_dir, shared_memory_dir
    from tools.memory_tool_store import MemoryStore
    moved = {}
    for target, name in (('memory', 'MEMORY.md'),):
        shared, own = shared_memory_dir(target), get_memory_dir() / name
        if shared is None or not own.is_file():
            continue
        raw, readable = MemoryStore._read_raw_checked(own)
        if not readable:
            continue
        entries = MemoryStore._parse_entries(raw)
        if entries:
            shared.mkdir(parents=True, exist_ok=True)
            path = shared / name
            with MemoryStore._file_lock(path):
                current, readable = MemoryStore._read_raw_checked(path)
                if not readable:
                    raise ValueError('Shared memory is unreadable')
                MemoryStore._write_file(path, list(dict.fromkeys(MemoryStore._parse_entries(current) + entries)))
        kept = own.with_name(name + '.adopted')
        own.replace(kept if not kept.exists() else own.with_name(name + '.adopted.' + str(int(time.time()))))
        moved[target] = len(entries)
    return moved


def project_memory(root, profile, name, arguments, review=None):
    home = _profile_home(root, profile)
    if not isinstance(arguments, dict):
        raise ValueError('Invalid memory arguments')
    if name in ('read_project_memory', 'adopt_project_memory'):
        allowed = set()
    elif name in ('update_project_memory', 'prepare_project_memory'):
        allowed = {'action', 'target', 'content', 'old_text', 'operations'}
    else:
        raise ValueError('Unknown project memory tool')
    if set(arguments) - allowed:
        raise ValueError('Memory tools cannot select a profile or path')
    from hermes_constants import set_hermes_home_override, reset_hermes_home_override
    token = set_hermes_home_override(home)
    try:
        _refuse_links(home)
        if name == 'adopt_project_memory':
            return {'success': True, 'moved': _adopt()}
        from tools.memory_tool import load_on_disk_store, memory_tool, apply_memory_pending
        store = load_on_disk_store()
        if name == 'read_project_memory':
            return {target: _entries(store, target) for target in ('memory', 'user')}
        if name == 'prepare_project_memory':
            target = arguments.get('target') or 'memory'
            if target not in ('memory', 'user') or not store.target_enabled(target):
                return {'success': False, 'error': 'Memory target is unavailable'}
            payload = {**arguments, 'target': target}
            if arguments.get('operations'):
                resolved = store.resolve_batch_entries(target, arguments['operations'])
                if not resolved.get('success'): return resolved
                payload.update(action='batch', operations=[{**op, **({'matched_entry': entry} if entry is not None else {})}
                    for op, entry in zip(arguments['operations'], resolved['matched_entries'])])
            elif arguments.get('action') in ('replace', 'remove'):
                resolved = store.resolve_entry(target, arguments.get('old_text') or '', arguments['action'])
                if not resolved.get('success'): return resolved
                payload['matched_entry'] = resolved['matched_entry']
            return {'success': True, 'payload': payload}
        if review is not None:
            # Main supplies the reviewed payload, never the model. Hermes checks
            # the pinned full entry under its lock before replacing/removing it.
            return apply_memory_pending(review, store)
        return json.loads(memory_tool(store=store, **arguments))
    finally:
        reset_hermes_home_override(token)


def adopt_all(root, profiles):
    """At start-up: every chat's own notes move to its app's memory, oldest chat first. One profile that
    fails leaves the others unaffected, and is tried again when its chat next sends a message."""
    done = {}
    for profile in profiles:
        try:
            done[profile] = project_memory(root, profile, 'adopt_project_memory', {})['moved']
        except Exception as error:
            done[profile] = {'error': str(error)}
    return done
