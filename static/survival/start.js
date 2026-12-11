// Keep the start screen usable even if a game module or graphics cannot load.
(() => {
  const button = document.querySelector('#enter-room');
  const label = document.querySelector('#enter-label');
  const status = document.querySelector('#loading-status');

  function showFailure(error) {
    document.querySelector('#entry-overlay').hidden = false;
    document.body.classList.remove('playing');
    label.textContent = 'Reload game';
    document.querySelector('#game-title').textContent = 'Unable to load';
    button.hidden = false;
    button.disabled = false;
    button.onclick = () => window.location.reload();
    status.textContent = 'The room could not load. It needs WebGL 2 graphics and a desktop browser. Check that the local server is running, then reload.';
    console.warn('Last Post could not start:', error);
  }

  import('./game.js')
    .then((game) => game.initialize(showFailure))
    .catch(showFailure);
})();
