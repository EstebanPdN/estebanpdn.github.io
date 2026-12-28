"""Render public port versions into static pages from one maintained registry.

Release availability is independent of development completion. Rendering happens
at build time so direct visits and animated navigation show the same metadata.
"""
from html import escape
import json
from pathlib import Path
import re

MARKER = re.compile(r'<!-- port-(status|release):\s*([a-z0-9-]+)(?:\s+(completed))?\s*-->')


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
    if '<!-- port-' not in html:
        return html
    snapshot = json.loads((Path(root) / 'public/data/port-downloads.json').read_text())
    if '<!-- port-downloads -->' in html:
        html = html.replace('<!-- port-downloads -->', download_summary('all', snapshot))
    registry = json.loads((Path(root) / 'public/data/port-releases.json').read_text())

    def render(match):
        kind, project, completed = match.groups()
        entry = registry['ports'][project]
        stable = entry.get('stable')
        if stable and (not stable['version'].startswith('v') or not stable['url'].startswith('https://github.com/EstebanPdN/')):
            raise ValueError(f'Invalid stable release for {project}')
        upcoming = entry.get('upcoming')
        beta = entry.get('beta')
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
