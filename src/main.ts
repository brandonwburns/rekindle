import { Game } from './game';

const container = document.getElementById('game')!;
const overlay = document.getElementById('overlay')!;
const startBtn = document.getElementById('start') as HTMLButtonElement;

function showError(message: string) {
  const el = document.createElement('div');
  el.id = 'error';
  el.textContent = message;
  document.body.appendChild(el);
}

let game: Game | null = null;
try {
  const t0 = performance.now();
  game = new Game(container);
  const t1 = performance.now();
  game.loop();
  // load timings, handy when checking performance
  (window as unknown as { __boot: Record<string, number> }).__boot = { build: t1 - t0, firstFrame: performance.now() - t1 };
} catch (err) {
  console.error(err);
  showError('Rekindle needs WebGL 2 to run. Try a recent version of Chrome, Edge, Firefox or Safari on a computer.');
}

if (game) {
  const g = game;
  const begin = () => {
    overlay.classList.add('gone');
    g.begin();
  };
  startBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    begin();
  });
  overlay.addEventListener('click', begin);
  g.onPauseChange = (paused) => {
    if (paused) {
      overlay.classList.add('paused');
      overlay.classList.remove('gone');
      startBtn.textContent = 'Continue';
    } else {
      overlay.classList.add('gone');
    }
  };
}
