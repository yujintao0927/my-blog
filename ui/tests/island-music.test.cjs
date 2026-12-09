const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'island-music.js'), 'utf8');
const createMusic = runInNewContext(source+'\ncreateIslandMusic');

function media() {
  return {
    paused:true,
    paths:[],
    play() {
      this.paths.push(this.src);
      this.paused=false;
      return Promise.resolve();
    },
    pause() { this.paused=true; }
  };
}

test('a gesture starts the island loop and scene transitions switch the same player', () => {
  const audio=media();
  const music=createMusic(audio);
  assert.equal(audio.paths.length,0);
  music.start();
  assert.match(audio.src,/island-loop\.mp3$/);
  assert.equal(audio.loop,true);
  music.start();
  assert.equal(audio.paths.length,1);
  music.useScene('sea');
  assert.match(audio.src,/bay-loop\.mp3$/);
  music.useScene('island');
  assert.match(audio.src,/island-loop\.mp3$/);
  assert.equal(audio.paths.length,3);
});

test('muting and backgrounding pause playback, even if the scene changes', () => {
  const audio=media();
  const music=createMusic(audio,true);
  music.start();
  assert.equal(audio.paths.length,0);
  music.setMuted(false);
  assert.equal(audio.paths.length,1);
  music.setHidden(true);
  music.useScene('sea');
  assert.equal(audio.paused,true);
  assert.equal(audio.paths.length,1);
  music.setHidden(false);
  assert.match(audio.src,/bay-loop\.mp3$/);
  assert.equal(audio.paths.length,2);
  music.setMuted(true);
  assert.equal(audio.paused,true);
});

test('the next gesture can recover after the browser rejects playback', async () => {
  const audio=media();
  let rejected=false;
  const play=audio.play;
  audio.play=function() {
    if(!rejected) {
      rejected=true;
      return Promise.reject(new Error('autoplay blocked'));
    }
    return play.call(this);
  };
  const music=createMusic(audio);
  music.start();
  await Promise.resolve();
  assert.equal(audio.paused,true);
  music.start();
  assert.equal(audio.paused,false);
});
