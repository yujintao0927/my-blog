const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'workshop-profile.js'), 'utf8');
const { readWorkshopProfile, workshopProfileData } = runInNewContext(
  source + '\n({readWorkshopProfile, workshopProfileData})', {URL},
);

test('logbook chapters read the public profile and keep the published experience order', async () => {
  const calls = [];
  const result = await readWorkshopProfile('https:', async path => {
    calls.push(path);
    return {ok:true, json:async () => ({data:{nickname:'青禾', visibility:{}, fields:{bio:'private'},
      experiences:[{type:'work',organization:'工作室'}, {type:'education',organization:'大学'}],
      resumeDownloadEnabled:true}})};
  });
  assert.deepEqual(calls, ['/api/v1/profile']);
  assert.equal(result.nickname, '青禾');
  assert.equal(result.bio, '');
  assert.equal(result.experiences.map(row => row.organization).join(','), '工作室,大学');
  assert.equal(result.resume, '/api/v1/resume/download');
  assert.equal(result.sample, false);
});

test('empty and unrecognized data do not create cards, and contact URLs use known protocols', () => {
  const profile = workshopProfileData({avatar:{url:'javascript:alert(1)'},
    contacts:[{}, {label:'邮箱',value:'mailto:hi@example.com'}],
    socialLinks:[{label:'资料',value:'javascript:alert(1)'}],
    experiences:[{type:'work'}, {type:'other',organization:'Unknown'}]});
  assert.equal(profile.avatar, '');
  assert.equal(profile.contacts.length, 1);
  assert.equal(profile.contacts[0].href, 'mailto:hi@example.com');
  assert.equal(profile.socialLinks[0].href, '');
  assert.equal(profile.experiences.length, 0);
  assert.equal(profile.resume, '');
});

test('file previews have labeled sample data while a failed live request stays an error', async () => {
  const sample = await readWorkshopProfile('file:', () => assert.fail('offline preview made a request'));
  assert.equal(sample.sample, true);
  assert.ok(sample.bio && sample.experiences.length);
  await assert.rejects(readWorkshopProfile('https:', async () => ({ok:false})));
});
