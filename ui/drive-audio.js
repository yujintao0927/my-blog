function makeWheelsAudio() {
  let context, motor, windings, engineLevel, surface, master;
  let muted = false;
  let bumpAt = -1;
  let lastThump = 0;
  function enable() {
    if (!context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      context = new Audio();
      master = context.createGain();
      master.gain.value = .24;
      master.connect(context.destination);
      const soft = context.createBiquadFilter();
      soft.type = 'lowpass';
      soft.frequency.value = 1450;
      engineLevel = context.createGain();
      engineLevel.gain.value = 0;
      motor = context.createOscillator();
      motor.type = 'sine';
      motor.frequency.value = 72;
      motor.connect(soft).connect(engineLevel).connect(master);
      motor.start();
      windings=context.createOscillator();
      const harmonic=context.createGain();
      harmonic.gain.value=.18;
      windings.type='triangle';
      windings.frequency.value=144;
      windings.connect(harmonic).connect(soft);
      windings.start();
      const texture = context.createBuffer(1,context.sampleRate,context.sampleRate);
      const samples = texture.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random()*2-1;
      const grit = context.createBufferSource();
      grit.buffer = texture;
      grit.loop = true;
      const band = context.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 560;
      surface = context.createGain();
      surface.gain.value = 0;
      grit.connect(band).connect(surface).connect(master);
      grit.start();
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
  }
  function blip(type, frequency, finish, strength, duration) {
    if (!context || muted) return;
    const time = context.currentTime;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency,time);
    oscillator.frequency.exponentialRampToValueAtTime(finish,time+duration);
    envelope.gain.setValueAtTime(.0001,time);
    envelope.gain.exponentialRampToValueAtTime(strength,time+.026);
    envelope.gain.exponentialRampToValueAtTime(.0001,time+duration);
    oscillator.connect(envelope).connect(master);
    oscillator.start(time);
    oscillator.stop(time+duration+.018);
  }
  function render(driving, pose, throttle) {
    if (!context) return;
    const time = context.currentTime;
    const load=Math.abs(throttle);
    const frequency=72+Math.min(25,pose.speed)*7.6+load*(pose.grounded?17:44);
    motor.frequency.setTargetAtTime(frequency,time,.10);
    windings.frequency.setTargetAtTime(2.012*frequency,time,.09);
    engineLevel.gain.setTargetAtTime(driving ? Math.min(.15,pose.speed*.004+load*.063) : 0,time,.09);
    surface.gain.setTargetAtTime(driving && pose.grounded ? Math.min(.27,pose.skid*.19+pose.speed*.008) : 0,time,.10);
    if (driving && pose.impact > .20 && pose.impact > lastThump+.115 && time-bumpAt>.18) {
      bumpAt=time;
      blip('sine',119,43,Math.min(.32,pose.impact*.16),.20);
    }
    lastThump=pose.impact;
  }
  function horn() {
    enable();
    blip('triangle',291,279,.38,.35);
    blip('sine',373,360,.19,.29);
  }
  function mute() {
    enable();
    if (!context) return;
    muted=!muted;
    master.gain.setTargetAtTime(muted ? 0 : .24,context.currentTime,.09);
  }
  function chime(tone) {
    enable();
    blip('sine',tone,tone*.987,.27,.65);
    blip('sine',tone*2.03,tone*2.02,.07,.44);
  }
  return {enable, render, horn, mute, chime};
}
