import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

const html = fs.readFileSync('index.html', 'utf8');
const game = fs.readFileSync('src/game-polish.js', 'utf8');
const css = fs.readFileSync('src/game-polish.css', 'utf8');

describe('crossword production game layer', () => {
  it('loads after the core player', () => {
    const main = html.indexOf('/src/main.js');
    const polish = html.indexOf('/src/game-polish.js');
    expect(main).toBeGreaterThanOrEqual(0);
    expect(polish).toBeGreaterThan(main);
  });

  it('ships a route-local favicon so production pages do not 404 /favicon.ico', () => {
    expect(html).toContain('rel="icon"');
    expect(html).toContain('href="./favicon.svg"');
    expect(fs.existsSync('public/favicon.svg')).toBe(true);
  });

  it('adds timer score hints completion and sharing', () => {
    expect(game).toContain('data-game-stat="timer"');
    expect(game).toContain('data-game-stat="score"');
    expect(game).toContain('data-game-stat="hints"');
    expect(game).toContain('completion-card');
    expect(game).toContain('navigator.clipboard.writeText');
  });

  it('guards destructive reset and reveal actions', () => {
    expect(game).toContain("action === 'clear'");
    expect(game).toContain("action === 'reveal'");
    expect(game).toContain('event.stopImmediatePropagation()');
    expect(game).toContain('forfeitGameSession(session)');
  });

  it('keeps secondary archive material out of the primary play hierarchy', () => {
    expect(game).toContain("details.className = 'game-secondary'");
    expect(game).toContain("summary.textContent = index === 0 ? 'Puzzle archive' : 'Puzzle exports'");
  });

  it('has responsive HUD and completion layouts', () => {
    expect(css).toContain('.game-hud');
    expect(css).toContain('.completion-card');
    expect(css).toContain('@media (max-width: 600px)');
    expect(css).toContain('position: sticky');
  });

  it('keeps keyboard focus inside the completion dialog and restores it on close', () => {
    expect(game).toContain('let completionReturnFocus = null;');
    expect(game).toContain('closeCompletionCard(card)');
    expect(game).toContain("event.key !== 'Tab'");
    expect(game).toContain('event.shiftKey && document.activeElement === first');
    expect(game).toContain('returnTarget.focus({ preventScroll: true });');
  });

  it('removes the completion keydown listener whenever the card closes or is replaced', () => {
    const lifecycle = game.match(/let completionReturnFocus = null;[\s\S]*?(?=\nfunction renderCompletion)/)[0];
    const removed = [];
    const card = { remove: () => removed.push('card'), };
    const ctx = { document: { contains: () => false }, window: {} };
    runInNewContext(`${lifecycle}
      completionKeydownCleanup = () => removed.push('listener');
      closeCompletionCard(card);
      completionKeydownCleanup = () => removed.push('listener');
      closeCompletionCard(card);
    `, { ...ctx, removed, card });
    expect(removed).toEqual(['listener', 'card', 'listener', 'card']);
  });
});

it('does not let storage rejection interrupt the clue or completion flow', () => {
  const save = game.match(/function saveSession\(\)[\s\S]*?(?=\nfunction currentPuzzlePath)/)[0];
  const complete = game.match(/function completeGame\(\)[\s\S]*?(?=\nfunction renderCompletion)/)[0];
  const safeWrite = game.match(/function safeWriteJson\([\s\S]*?(?=\nfunction saveSession)/)?.[0] || '';
  const finished = { puzzleId: 'fixture', completedAt: 123 };
  const cards = [];
  const ctx = {
    session: { puzzleId: 'fixture' }, puzzle: { id: 'fixture' }, SESSION_PREFIX:'session:', CAREER_KEY:'career',
    localStorage: { setItem() { throw new Error('Storage denied'); } },
    finishGameSession: () => finished, elapsedSeconds: () => 2, scoreGameSession: () => 900,
    careerStats: () => ({}), updateCareerStats: () => ({ gamesSolved: 1 }),
    renderCompletion: (...args) => cards.push(args), updateHud: () => {}
  };
  runInNewContext(safeWrite+'\n'+save+'\n'+complete,ctx);
  expect(() => ctx.saveSession()).not.toThrow();
  expect(() => ctx.completeGame()).not.toThrow();
  expect(ctx.session).toBe(finished);
  expect(cards).toEqual([[900,2,{gamesSolved:1},false]]);
});

it('updates the share button even after the browser clears event.currentTarget', async () => {
  const handler=game.match(/card\.querySelector\('\[data-completion-action="share"\]'\)\.addEventListener\('click', (async \(event\) => \{[\s\S]*?\n  \})\);/)[1];
  const button={textContent:'Share result'};
  const event={currentTarget:button};
  const ctx={score:0,seconds:0,session:{},puzzle:{title:'Test',id:'fixture'},shareResultText:()=>'Fixture result',
    navigator:{clipboard:{writeText:()=>{event.currentTarget=null;return Promise.resolve()}}}};
  await runInNewContext('('+handler+')',ctx)(event);
  expect(button.textContent).toBe('Copied');
});
