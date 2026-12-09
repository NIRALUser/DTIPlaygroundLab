#!/usr/bin/env python
"""Generate src/data/command-schemas.json: the argparse options of the dmriprep and dmrifiberprofile commands of the
installed DTIPlayground backend, for the command builder of the web UI.

Run it with the Python of the server environment (the one that imports dtiplayground):

    python scripts/generate_command_schemas.py [-o src/data/command-schemas.json]

The backend is not modified: the installed scripts (dmriprep.py / dmrifiberprofile.py next to the `dmriprep` /
`dmrifiberprofile` launchers on PATH) are executed with argparse.ArgumentParser.parse_args patched to raise an
exception carrying the parser, so no command runs.
"""

import argparse
import contextlib
import datetime
import io
import json
import os
import re
import runpy
import shutil
import sys
from pathlib import Path

TOOLS = ['dmriprep', 'dmrifiberprofile']
# commands that only make sense on the machine of the installation (configuration, tools, modules) or internally
SKIP = {'init', 'install-tools', 'update', 'add-module', 'remove-module', 'find-tools', 'batch-task'}


class _Captured(Exception):
    def __init__(self, parser):
        super().__init__('parser captured')
        self.parser = parser


def find_script(tool):
    """Python script of an installed tool: <tool>.py next to the launcher on PATH (or the launcher if it is Python)."""
    launcher = shutil.which(tool)
    if launcher is None:
        raise SystemExit('{} is not on PATH'.format(tool))
    launcher = Path(launcher).resolve()
    candidate = launcher.with_name(tool + '.py')
    if candidate.is_file():
        return candidate
    return launcher


def capture_parser(script):
    original = argparse.ArgumentParser.parse_args

    def fake_parse_args(self, *args, **kwargs):
        raise _Captured(self)

    argparse.ArgumentParser.parse_args = fake_parse_args
    saved_argv = sys.argv
    sys.argv = [str(script), '--help']  # len(argv) > 1: the scripts print the help and exit when called alone
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            runpy.run_path(str(script), run_name='__dtiplaygroundlab_schema__')
    except _Captured as c:
        return c.parser
    finally:
        argparse.ArgumentParser.parse_args = original
        sys.argv = saved_argv
    raise SystemExit('{} did not call parse_args'.format(script))


def jsonable(value):
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, (list, tuple, set)):
        items = [jsonable(v) for v in value]
        return sorted(items, key=str) if isinstance(value, set) else items
    if isinstance(value, dict):
        return {str(k): jsonable(v) for k, v in sorted(value.items(), key=lambda kv: str(kv[0]))}
    return str(value)


def action_kind(action):
    names = {
        argparse._StoreAction: 'store', argparse._StoreTrueAction: 'store_true',
        argparse._StoreFalseAction: 'store_false', argparse._AppendAction: 'append',
        argparse._AppendConstAction: 'append_const', argparse._StoreConstAction: 'store_const',
        argparse._CountAction: 'count',
    }
    for cls, name in names.items():
        if type(action) is cls:
            return name
    if type(action).__name__ == 'BooleanOptionalAction':
        return 'boolean_optional'  # --x / --no-x
    return re.sub(r'(?<!^)(?=[A-Z])', '_', type(action).__name__.strip('_').replace('Action', '')).lower() or 'store'


def type_name(action):
    t = action.type
    if t is None:
        if action_kind(action) in ('store_true', 'store_false'):
            return 'bool'
        if action_kind(action) == 'count':
            return 'int'
        return 'str'
    for py, name in ((int, 'int'), (float, 'float'), (str, 'str'), (bool, 'bool')):
        if t is py:
            return name
    if action_kind(action) == 'boolean_optional':
        return 'bool'
    return 'str'  # custom converters (argparse.FileType, functions) take a string


def nargs_value(action):
    n = action.nargs
    if n is None:
        return None
    if isinstance(n, int):
        return n
    return str(n)


UUID = re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', re.I)


def format_help(action, text):
    """Help as argparse prints it (%(default)s expanded, %% -> %)."""
    if not text:
        return text
    params = dict(vars(action), prog='')
    for name in list(params):
        if params[name] is argparse.SUPPRESS:
            del params[name]
    if params.get('choices') is not None:
        params['choices'] = ', '.join(str(c) for c in params['choices'])
    try:
        return text % params
    except (KeyError, TypeError, ValueError):
        return text


def portable_default(action):
    """Default of an option, without what depends on the machine or the moment it is generated (home folder of the
    user running the generator, random execution ids): the output is the same for every run."""
    if action.default is argparse.SUPPRESS:
        return None
    value = jsonable(action.default)
    home = str(Path.home())
    if isinstance(value, str):
        if UUID.match(value):
            return None
        if value == home or value.startswith(home + os.sep):
            return '~' + value[len(home):]
    return value


def option_schema(action, groups):
    positional = not action.option_strings
    help_text = action.help if action.help != argparse.SUPPRESS else None
    entry = {
        'dest': action.dest,
        'flags': list(action.option_strings),
        'help': format_help(action, help_text),
        'type': type_name(action),
        'choices': jsonable(list(action.choices)) if action.choices is not None else None,
        'default': portable_default(action),
        'nargs': nargs_value(action),
        'required': bool(action.required) if not positional else action.nargs not in ('?', '*'),
        'action': action_kind(action),
        'positional': positional,
        'metavar': jsonable(action.metavar),
    }
    group = groups.get(id(action))
    if group is not None:
        entry['exclusive_group'] = group
    return entry


def parser_options(parser):
    """Options of a parser, in the order of the command line help (positionals in their order)."""
    groups = {}
    for n, g in enumerate(parser._mutually_exclusive_groups, 1):
        for a in g._group_actions:
            groups[id(a)] = 'group{}'.format(n)
    options = []
    for action in parser._actions:
        if isinstance(action, (argparse._HelpAction, argparse._VersionAction, argparse._SubParsersAction)):
            continue
        if action.help == argparse.SUPPRESS:
            continue
        options.append(option_schema(action, groups))
    return options


def subcommands(parser):
    for action in parser._actions:
        if isinstance(action, argparse._SubParsersAction):
            helps = {a.dest: a.help for a in action._choices_actions}
            return action, helps
    return None, {}


def tool_schema(tool):
    parser = capture_parser(find_script(tool))
    action, helps = subcommands(parser)
    commands = {}
    for name in sorted(action.choices if action else []):
        if name in SKIP:
            continue
        sub = action.choices[name]
        commands[name] = {
            'help': helps.get(name) or '',
            'description': sub.description or '',
            'options': parser_options(sub),
        }
    return commands, parser_options(parser), parser.description or ''


def backend_version():
    try:
        from dtiplayground.config import INFO
        return INFO['dtiplayground']['version']
    except Exception:
        return None


def main():
    here = Path(__file__).resolve().parent.parent
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('-o', '--output', default=str(here.joinpath('src', 'data', 'command-schemas.json')))
    ap.add_argument('--timestamp', default=None,
                    help='generated_at value (default: now, or $SOURCE_DATE_EPOCH for reproducible output)')
    args = ap.parse_args()

    tools, global_options, descriptions = {}, {}, {}
    for tool in TOOLS:
        tools[tool], global_options[tool], descriptions[tool] = tool_schema(tool)

    if args.timestamp:
        stamp = args.timestamp
    elif os.environ.get('SOURCE_DATE_EPOCH'):
        stamp = datetime.datetime.utcfromtimestamp(int(os.environ['SOURCE_DATE_EPOCH'])).isoformat(timespec='seconds') + 'Z'
    else:
        stamp = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00', 'Z')
    data = {
        'generated_at': stamp,
        'backend_version': backend_version(),
        'tools': tools,
        'global_options': global_options,
        'tool_descriptions': descriptions,
    }
    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, indent=1, sort_keys=True, ensure_ascii=False) + '\n')
    counts = ', '.join('{} {}'.format(t, len(c)) for t, c in tools.items())
    print('Wrote {} (backend {}; commands: {})'.format(out, data['backend_version'], counts), file=sys.stderr)


if __name__ == '__main__':
    main()
