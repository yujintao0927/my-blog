import { expect, it } from 'vitest';
import { parseMediaConfirmation } from './media-confirmation';

it('requires an explicit nonempty public reason for every file', () => {
  expect(parseMediaConfirmation({media: [{id: 'm1', publicReasons: [{role: 'cover', contentId: 'c1'}]},
    {id: 'm2', publicReasons: ['开放简历']}]})).toEqual([{id: 'm1', reasons: ['cover / c1']}, {id: 'm2', reasons: ['开放简历']}]);
});
it('fails closed on bare IDs, incomplete reasons and partial malformed confirmations', () => {
  for (const fields of [{mediaIds: ['m1']}, {media: [{id: 'm1', publicReasons: []}]},
    {media: [{id: 'm1', publicReasons: [{role: ''}]}]},
    {media: [{id: 'm1', publicReasons: ['公开']}, {id: 'm2'}]},
    {media: [{id: 'm1', publicReasons: ['公开']}, {id: 'm1', publicReasons: ['封面']}]}]) {
    expect(parseMediaConfirmation(fields)).toEqual([]);
  }
});
