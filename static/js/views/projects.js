// Project list: create, open, duplicate, import/export, delete.
import * as api from '../api.js';
import { blankProject, normalizeProject, sampleProject, switchbackProject, uid, werewolfProject, whistProject } from '../model.js';
import { confirmDialog, download, field, fmtTime, h, modal, toast } from '../ui.js';
import { blankPuzzleProject, normalizePuzzleProject } from '../puzzle/model.js';
import { heroesProject } from '../heroes.js';
import { greedProject } from '../puzzle/samples.js';

const load = (data) => (data?.kind === 'puzzle' ? normalizePuzzleProject(data) : normalizeProject(data));

export async function renderProjects(root, ctx) {
  const list = h('div', { class: 'project-grid' });
  const page = h('div', { class: 'page' },
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, 'Projects'),
        h('p', { class: 'muted' }, 'Each project is one card game: its cards, its rules and setup, and its playtest sessions.')),
      h('div', { class: 'row gap' },
        h('button', { class: 'btn', onclick: importProject }, 'Import JSON…'),
        h('button', { class: 'btn primary', onclick: newProject }, '+ New project'))),
    list);
  root.append(page);

  async function refresh() {
    const projects = await api.listProjects();
    list.replaceChildren();
    if (!projects.length) {
      list.append(h('div', { class: 'empty-card' },
        h('h3', {}, 'No projects yet'),
        h('p', {}, 'Start a blank game, or load a sample to see how the test bench works.'),
        h('div', { class: 'row gap wrap' },
          h('button', { class: 'btn', onclick: () => create(sampleProject()) }, 'Sample: Harbour Lights (free-form)'),
          h('button', { class: 'btn', onclick: () => create(whistProject()) }, 'Sample: Whist (automated rules)'),
          h('button', { class: 'btn', onclick: () => create(switchbackProject()) }, 'Sample: Switchback (shedding)'),
          h('button', { class: 'btn', onclick: () => create(werewolfProject()) }, 'Sample: Werewolves: Spirits (set collection)'),
          h('button', { class: 'btn', onclick: () => create(heroesProject()) }, 'Sample: Super, Probably (super heroes, argue and vote)'),
          h('button', { class: 'btn', onclick: () => create(greedProject()) }, 'Sample: Greed (speed puzzle)'),
          h('button', { class: 'btn primary', onclick: newProject }, '+ New project'))));
      return;
    }
    for (const p of projects) {
      list.append(h('article', { class: 'project-card' },
        h('a', { class: 'project-open', href: `#/p/${p.id}/${p.kind === 'puzzle' ? 'levels' : 'cards'}` },
          h('h3', {}, p.name, p.kind === 'puzzle' ? h('span', { class: 'badge kind-badge' }, 'puzzle') : null),
          h('p', { class: 'muted clamp' }, p.description || 'No description'),
          h('div', { class: 'meta' },
            p.kind === 'puzzle' ? h('span', {}, `${p.levelCount} levels`) : h('span', {}, `${p.cardCount} card types`),
            p.players && p.kind !== 'puzzle' ? h('span', {}, `${p.players.min}-${p.players.max} players`) : null,
            h('span', {}, fmtTime(p.updated)))),
        h('div', { class: 'project-actions' },
          h('a', { class: 'btn small primary', href: `#/p/${p.id}/${p.kind === 'puzzle' ? 'tests' : 'play'}` }, 'Playtest'),
          h('button', { class: 'btn small', onclick: () => duplicate(p.id) }, 'Duplicate'),
          h('button', { class: 'btn small', onclick: () => exportProject(p.id) }, 'Export'),
          h('button', { class: 'btn small danger', onclick: () => remove(p) }, 'Delete'))));
    }
  }

  async function create(project) {
    await api.saveProject(project);
    ctx.navigate(`#/p/${project.id}/${project.kind === 'puzzle' ? 'levels' : 'cards'}`);
  }

  function newProject() {
    const name = h('input', { type: 'text', placeholder: 'e.g. Dragon Market', value: '' });
    const desc = h('textarea', { rows: 3, placeholder: 'One or two lines about the game idea' });
    const template = h('select', {},
      h('option', { value: 'blank' }, 'Blank: draw pile, discard, table, hands and a score counter'),
      h('option', { value: 'sample' }, 'Copy of the sample game (Harbour Lights)'),
      h('option', { value: 'whist' }, 'Classic Whist (trick-taking, legal moves and scoring automated)'),
      h('option', { value: 'switchback' }, 'Switchback (shedding: match colour or value, action cards, round scoring)'),
      h('option', { value: 'werewolf' }, 'Werewolves: Spirits (set collection: actions per turn, face-up market, best-combination scoring)'),
      h('option', { value: 'heroes' }, 'Super, Probably (build a super hero, then argue about who copes better)'),
      h('option', { value: 'puzzle' }, 'Blank puzzle: a timed grid puzzle with levels'),
      h('option', { value: 'greed' }, 'Greed (speed puzzle: sweep up the peas, avoid the sprouts)'));
    modal('New project', h('div', { class: 'stack' },
      field('Name', name),
      field('Description', desc),
      field('Start from', template)), [
      { label: 'Cancel' },
      {
        label: 'Create', kind: 'primary', onClick: async () => {
          const p = { sample: sampleProject, whist: whistProject, switchback: switchbackProject, werewolf: werewolfProject, heroes: heroesProject, puzzle: blankPuzzleProject, greed: greedProject }[template.value]?.() || blankProject();
          p.name = name.value.trim() || (template.value === 'blank' ? 'Untitled game' : p.name);
          if (desc.value.trim()) p.description = desc.value.trim();
          await create(p);
        },
      },
    ]);
  }

  async function duplicate(id) {
    const p = load(await api.getProject(id));
    p.id = uid('p_');
    p.name += ' (copy)';
    p.created = Date.now();
    await api.saveProject(p);
    toast('Duplicated');
    refresh();
  }

  async function exportProject(id) {
    const p = await api.getProject(id);
    download(`${p.name.replace(/[^\w-]+/g, '_')}.${p.kind === 'puzzle' ? 'puzzle' : 'cardgame'}.json`, JSON.stringify(p, null, 2));
  }

  function importProject() {
    const input = h('input', { type: 'file', accept: '.json,application/json' });
    input.onchange = async () => {
      try {
        const data = JSON.parse(await input.files[0].text());
        const p = load(data);
        p.id = uid('p_');
        await api.saveProject(p);
        toast(`Imported "${p.name}"`);
        refresh();
      } catch (e) {
        toast('Import failed: ' + e.message, 'error');
      }
    };
    input.click();
  }

  async function remove(p) {
    if (!(await confirmDialog('Delete project', `Delete "${p.name}" and its saved sessions?`, 'Delete'))) return;
    await api.deleteProject(p.id);
    refresh();
  }

  await refresh();
}
