function createIslandMusic(player, muted=false) {
  const tracks={island:'assets/island-loop.mp3',sea:'assets/bay-loop.mp3'};
  let scene='island';
  let loaded;
  let started=false;
  let hidden=false;
  player.loop=true;

  function sync() {
    if (!started || muted || hidden) {
      if (!player.paused) player.pause();
      return;
    }
    if (scene!==loaded) {
      player.pause();
      player.src=tracks[scene];
      loaded=scene;
    }
    // Policies that block playback can be retried on the next user gesture.
    if (player.paused) player.play().catch(()=>{});
  }

  return {
    start() { started=true;sync(); },
    useScene(next) { scene=next;sync(); },
    setMuted(value) { muted=value;sync(); },
    setHidden(value) { hidden=value;sync(); },
    get enabled() { return started && !muted; },
    get muted() { return muted; }
  };
}
