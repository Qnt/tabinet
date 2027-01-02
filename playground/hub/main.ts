import '../../src/card/card.css';
import '../../src/hub/hub.css';
import '../../src/hub/sheet.css';
import '../../src/hub/deleted.css';
import card from '../../src/card/card.html?raw';
import { make as el } from '../../src/card/rows';
import { createDeleted } from '../../src/hub/deleted';
import { createHub } from '../../src/hub/hub';
import markup from '../../src/hub/hub.html?raw';
import { colorsButton } from './colors';
import './rate.css';
import { rateButton, testButton } from './rate';
import { AMOUNTS, createSample } from './sample';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
document.body.insertAdjacentHTML('afterbegin', markup);
$('room').insertAdjacentHTML('beforeend', card);

try {
  const sample = await createSample(),
    hub = await createHub($, sample),
    trial = el('div', { className: 'trial' }, 'Cards in the demo');
  createDeleted($, hub, sample);
  for (const n of AMOUNTS)
    trial.append(
      el('button', {
        type: 'button',
        textContent: String(n),
        onclick: () => {
          sample.amount(n);
          $('files').hidden = true;
          hub.read();
        },
      }),
    );
  $('files').append(
    trial,
    colorsButton(hub, () => {
      $('files').hidden = true;
    }),
    rateButton(),
    testButton(hub, () => {
      $('files').hidden = true;
    }),
  );
  Object.assign(window, { hub, sample });
} catch (e) {
  console.error(e);
  $('empty').textContent =
    e instanceof Error && e.message === 'WebGL 2'
      ? 'Your browser didn’t turn on WebGL 2, and the cards need it. Turn on hardware acceleration in the browser settings and reload the page.'
      : 'The cards didn’t load. Reload the page.';
}
