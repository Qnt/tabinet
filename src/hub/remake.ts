// Cards with a made-up look are made anew from their sites: the sheet that explains it, the work itself and the line that tells how far it is.
import { make as el } from '../card/rows';
import { count, type Hub } from './hub';
import { said } from './importer';
import markup from './remake.html?raw';
import { createSheet } from './sheet';
import type { Brought } from './source';
import { alone, createStudio } from './studio';

interface Line {
  text: string;
  go?: [words: string, fn: () => void, quiet?: boolean];
  /** False hides the cross; a function is what it does besides closing. */
  close?: boolean | (() => void);
  /** From 0 to 1. */
  done?: number;
}
const EACH = 4.5, // seconds for one page, measured on 28 sites
  took = (n: number) => {
    const seconds = Math.ceil((n * EACH) / 10) * 10,
      minutes = Math.round((n * EACH) / 60);
    if (seconds < 60) return `${seconds} seconds`;
    if (minutes < 90) return minutes === 1 ? '1 minute' : `${minutes} minutes`;
    return `${Math.round(minutes / 60)} hours`;
  };

const matched = (n: number) => `${count(n)} now ${n === 1 ? 'matches its site' : 'match their sites'}`;

export function createRemaker($: <T extends HTMLElement = HTMLElement>(id: string) => T, hub: Hub) {
  document.body.insertAdjacentHTML('beforeend', markup);
  const studio = createStudio(),
    sheet = createSheet(hub, $('remaker'), later);
  let running = false,
    stopping = false,
    explained = false,
    news: (() => void) | null = null; // offers once more to match the cards of an import, until its line is closed or the work begins

  // ---------- the line over the bar ----------
  let fading: ReturnType<typeof setTimeout> | undefined;
  /** `aloud`: people who listen to the page hear it. Not every number is worth that. */
  function tell(line: Line | null, forget = 0, aloud = true) {
    clearTimeout(fading);
    $('job').hidden = !line;
    if (!line) return;
    $('jobtext').textContent = line.text;
    $('jobgo').hidden = !line.go;
    if (line.go) {
      $('jobgo').textContent = line.go[0];
      $('jobgo').onclick = line.go[1];
      $('jobgo').classList.toggle('quiet', !!line.go[2]);
    }
    $('jobclose').hidden = line.close === false;
    $('jobclose').ariaLabel = typeof line.close === 'function' ? 'Stop' : 'Close';
    $('jobclose').onclick = () => {
      news = null;
      tell(null);
      if (typeof line.close === 'function') line.close();
    };
    $('gone').style.transform = `scaleX(${line.done ?? 0})`;
    if (aloud) hub.say(line.text);
    if (forget) fading = setTimeout(() => tell(null), forget);
  }

  // ---------- the sheet ----------
  function offer(button: HTMLElement) {
    const n = hub.early().length;
    if (running || !n) return;
    if (explained) return begin();
    $('howlong').textContent = `About ${took(n)} for ${count(n)}.`;
    sheet.open(button, $('remakeno'));
  }
  function later() {
    sheet.shut();
    news?.();
  }
  /** Called straight from a press: the question of Chrome needs it. */
  async function begin() {
    const asked = studio.ask();
    sheet.shut();
    hub.shut();
    const yes = await asked.catch(e => {
      console.error(e);
      return false;
    });
    if (!yes) return later();
    explained = true;
    if (!running && !(await alone(work))) tell({ text: 'This is already running in another tab' }, 6000);
  }
  $('remakeno').onclick = later;
  $('remakeyes').onclick = begin;

  // ---------- the work ----------
  const stop = () => {
    stopping = true;
    studio.close(); // the page that is open now is not waited for
  };
  async function work() {
    running = true;
    stopping = false;
    news = null;
    const failed = new Set<string>();
    let made = 0,
      paused = false;
    const next = () => hub.early().find(c => !failed.has(c.page)),
      progress = (aloud = false) => {
        const past = made + failed.size,
          total = past + hub.early().filter(c => !failed.has(c.page)).length,
          done = total ? past / total : 1;
        if (stopping) return;
        if (paused)
          tell({
            text: 'Paused while the small window is hidden',
            go: ['Show window', studio.show],
            close: stop,
            done,
          });
        else
          tell(
            {
              text: `Matching cards to their sites: ${past} of ${total}`,
              go: ['Stop', stop, true],
              close: false,
              done,
            },
            0,
            aloud,
          );
      };
    try {
      await studio.open(() => {
        stopping = true;
      });
      progress(true);
      for (let card = next(); card && !stopping; card = next()) {
        const { page } = card,
          covered = (yes: boolean) => {
            paused = yes;
            progress();
          },
          visit = await studio.visit(page, covered, !card.icon);
        if (stopping) break;
        if (visit && (await hub.remake(page, visit.portrait, visit.icon, () => stopping))) made++;
        else failed.add(page);
        progress();
      }
    } catch (e) {
      console.error(e);
      stopping = true;
    } finally {
      running = false;
      await studio.close().catch(e => console.error(e));
    }
    const rest = hub.early().length,
      again = (words: string): Line['go'] => [words, () => offer($('more'))];
    if (!rest) {
      hub.say(made ? matched(made) : 'All cards are ready');
      return tell(null);
    }
    if (stopping)
      return tell({
        text: `Stopped. ${count(rest)} still ${rest === 1 ? 'has' : 'have'} a temporary look`,
        go: again('Continue'),
      });
    tell({
      text: `${made ? `${matched(made)}. ` : ''}${rest === 1 ? '1 page' : `${rest} pages`} didn’t open. Try again, or open ${rest === 1 ? 'it' : 'them'} yourself and make the card there`,
      go: again('Try again'),
    });
  }

  // ---------- where it is found ----------
  const enter = el('button', { type: 'button', id: 'fromsites', hidden: true, onclick: () => offer($('more')) });
  $('backup').before(enter);
  // Before the sheet is measured and opened.
  $('more').addEventListener(
    'click',
    () => {
      const n = hub.early().length;
      $('fromchrome').hidden = running;
      enter.hidden = running || !n;
      enter.textContent = `Match ${count(n)} to ${n === 1 ? 'its site' : 'their sites'}`;
    },
    true,
  );

  /** The cards of an import are there. The line is only for what can be done next. */
  return function brought(done: Brought) {
    hub.say(said(done));
    news = () => {
      const n = hub.early().length;
      if (running) return;
      if (!done.cards || !n) return tell(null);
      tell({
        text: `${count(n)} ${n === 1 ? 'has' : 'have'} a temporary look`,
        go: ['Match to sites', () => offer($('more'))],
      });
    };
    news();
  };
}
