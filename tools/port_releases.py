"""Render public port versions into static pages from one maintained registry.

Release availability is independent of development completion. Rendering happens
at build time so direct visits and animated navigation show the same metadata.
"""
from datetime import datetime
from html import escape
import json
from pathlib import Path
import re
from urllib.parse import unquote

MARKER = re.compile(r'<!-- port-(status|release):\s*([a-z0-9-]+)(?:\s+(completed))?\s*-->')
FIELD = re.compile(r'{{release:([a-z0-9-]+)\.([a-z-]+)}}')


def release_label(release):
    return re.sub(r'^beta-', 'Public Beta ', release['version'], flags=re.I)


def release_field(match, registry):
    project, field = match.groups()
    if project == 'converter' and field == 'version':
        return escape(registry['converter'])
    entry = registry['ports'][project]
    release = entry.get('stable') or entry['beta']
    if field == 'number':
        return escape(release['version'].removeprefix('v'))
    if field == 'label':
        return escape(release_label(release))
    if field == 'filename':
        return escape(unquote(release['cia'].rsplit('/', 1)[1]))
    if field == 'qr':
        return f'install-qr/{project}-{escape(release["version"])}.png'
    if field in ('url', 'cia', 'version'):
        return escape(release[field])
    raise ValueError(f'Unknown release field: {field}')


def render_collection(html, ports):
    """Select stable entries for the carousel and regroup public cards on promotion."""
    number = 0

    def button(match):
        nonlocal number
        if not ports[match[1]].get('stable'):
            return ''
        number += 1
        return re.sub(r'(<span class="rail-number">)\d+', rf'\g<1>{number:02}', match[0])

    html = re.sub(r'<button\s+class="rail-project[^"]*"\s+data-console="(\w+)".*?</button\s*>', button, html, flags=re.S)
    html = html.replace('<!-- port-count -->', f'{number:02}')
    html = re.sub(r'<div class="hero-backdrop-layer" data-backdrop="(\w+)".*?</div\s*>',
                  lambda m: m[0] if ports[m[1]].get('stable') else '', html, flags=re.S)

    tiles = re.findall(r'<a\s+class="game-channel game-\w+".*?</a\s*>', html, re.S)
    groups = {'released': [], 'development': []}
    for tile in tiles:
        key = re.search(r'game-channel game-(\w+)', tile)[1]
        if ports[key].get('stable'):
            groups['released'].append(tile.replace('channel-status is-development', 'channel-status'))
        elif ports[key].get('beta'):
            groups['development'].append(tile)
    number = 0
    for group, cards in groups.items():
        for i, card in enumerate(cards):
            number += 1
            cards[i] = re.sub(r'(<span class="channel-index"[^>]*>)\d+', rf'\g<1>{number:02}', card)
        html = re.sub(rf'(<div\s+class="game-mosaic {group}-mosaic"[^>]*>).*?</div\s*>',
                      lambda m: m[1] + ''.join(cards) + '</div>', html, flags=re.S)
    if not groups['development']:
        html = re.sub(r'<div class="library-heading-row development-heading".*?</div\s*>\s*<div\s+class="game-mosaic development-mosaic".*?</div>', '', html, flags=re.S)
    return html


def render_history(html, entry, snapshot):
    """Keep authored history and measurements tied to their original versions."""
    version = entry['stable']['version']
    start = html.index('<ol class="tp-releases"')
    end = html.index('</ol', start)
    history = html[start:end].replace(' class="is-current"', '')
    for build in reversed(snapshot['versions']):
        tag = build['tag']
        if build['prerelease'] or not re.fullmatch(r'v\d+(?:\.\d+)+', tag) or f'<strong>{tag}</strong>' in history:
            continue
        if not any(f['name'].lower().endswith('.cia') for f in build['files']):
            continue
        date = datetime.fromisoformat(build['publishedAt'].replace('Z', '+00:00')).strftime('%B %-d, %Y')
        link = entry['stable']['url'].rsplit('/', 1)[0] + '/' + tag
        history += f'<li><strong>{tag}</strong><time>{date}</time><a class="folio-link" href="{escape(link)}" target="_blank" rel="noreferrer">Release notes</a></li>'
    history = re.sub(r'<li(\s*><strong>' + re.escape(version) + r'</strong>)', r'<li class="is-current"\1', history)
    return html[:start] + history + html[end:]


def download_summary(project, snapshot):
    """Keep the last file total in the static page, even without a GitHub connection."""
    records = snapshot.values() if project == 'all' else [snapshot[project]]
    count = sum(file['count'] for record in records for version in record['versions'] for file in version['files'])
    label = '<span class="dl-qualifier">file </span>downloads' if project != 'all' else f'file downloads across {len(snapshot)} ports'
    return f'''<button type="button" class="dl-trigger" data-dl-open="{project}" aria-haspopup="dialog" disabled>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>
      <span><strong data-dl-count>{count:,}</strong> {label}</span>
      <span class="dl-more">More info <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></span>
    </button>'''


def render_release_metadata(html, root):
    """Expand explicit release markers; reject unknown projects and bad records."""
    if '<!-- port-' not in html and '{{release:' not in html:
        return html
    snapshot = json.loads((Path(root) / 'public/data/port-downloads.json').read_text())
    if '<!-- port-downloads -->' in html:
        html = html.replace('<!-- port-downloads -->', download_summary('all', snapshot))
    registry = json.loads((Path(root) / 'public/data/port-releases.json').read_text())

    if '<!-- port-count -->' in html:
        html = render_collection(html, registry['ports'])
    if '<ol class="tp-releases"' in html:
        html = render_history(html, registry['ports']['dusklight'], snapshot['dusklight'])
    html = FIELD.sub(lambda match: release_field(match, registry), html)
    if '{{release:' in html:
        raise ValueError('Unresolved release placeholder')

    def render(match):
        kind, project, completed = match.groups()
        entry = registry['ports'][project]
        stable = entry.get('stable')
        if stable and (not stable['version'].startswith('v') or not stable['url'].startswith('https://github.com/EstebanPdN/')):
            raise ValueError(f'Invalid stable release for {project}')
        upcoming = entry.get('upcoming')
        beta = entry.get('beta')
        if beta:
            beta = {'version': release_label(beta), 'url': entry['page'] + '#install'}
        if beta and not re.fullmatch(r'[a-z0-9-]+\.html(?:#[a-z0-9-]+)?', beta['url']):
            raise ValueError(f'Invalid beta page for {project}')
        if kind == 'status':
            if stable:
                label = ('Completed' if completed else 'Released') + ' · ' + stable['version']
            elif upcoming:
                label = f'Completed · {upcoming["version"]} coming soon' if completed else f'Coming soon · {upcoming["version"]}'
            elif beta:
                label = 'In development · ' + beta['version']
            else:
                label = 'In development · Unreleased'
            return escape(label)
        if stable:
            content = f'<a href="{escape(stable["url"], quote=True)}" target="_blank" rel="noreferrer">Stable release · {escape(stable["version"])}</a>'
            experimental = entry.get('experimental')
            if experimental:
                if not experimental['url'].startswith('https://github.com/EstebanPdN/'):
                    raise ValueError(f'Invalid experimental release for {project}')
                content += f'<a href="{escape(experimental["url"], quote=True)}" target="_blank" rel="noreferrer">Experimental · {escape(experimental["version"])}</a>'
        elif upcoming:
            content = f'<a href="{escape(upcoming["url"], quote=True)}">{escape(upcoming["version"])} · Coming soon</a>'
        elif beta:
            content = f'<a href="{escape(beta["url"], quote=True)}">{escape(beta["version"])} · Play now</a>'
        else:
            return f'<p class="port-unreleased" data-port-status="{project}">In development · No public release yet</p>'
        return f'<div class="port-release" data-port-release="{project}" role="group" aria-label="Releases and downloads">{content}{download_summary(project, snapshot)}</div>'

    return MARKER.sub(render, html)
