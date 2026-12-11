import { describe, expect, it } from 'vitest';
import { listRetiredModels } from '@agiworkforce/model-registry';

import {
  describeRetiredModel,
  getModelMetadataById,
  getRetiredModelMetadataById,
  isCurrentModel,
  listChatModels,
  modelDisplayNameById,
  resolveRetiredModelSuccessor,
} from '../model-catalog';

const preserved = listRetiredModels().filter((record) => record.metadataPreserved);
const bare = listRetiredModels().filter((record) => !record.metadataPreserved);

describe('retired model metadata', () => {
  it('uses the catalogued retirement date as the picker cutoff', () => {
    const model = listChatModels()[0]!;
    const dated = { ...model, deprecation_date: '2026-09-27' };
    expect(isCurrentModel(dated, Date.parse('2026-09-26T23:59:59Z'))).toBe(true);
    expect(isCurrentModel(dated, Date.parse('2026-09-27T00:00:00Z'))).toBe(false);
    expect(isCurrentModel({ ...model, deprecated: true }, 0)).toBe(false);
  });

  it('has something to read: the registry preserves at least one retirement', () => {
    expect(preserved.length).toBeGreaterThan(0);
  });

  it('answers for an id the live catalogue has dropped', () => {
    const record = preserved[0]!;
    expect(getModelMetadataById(record.id)).toBeNull();

    const retired = getRetiredModelMetadataById(record.id);
    expect(retired?.id).toBe(record.id);
    expect(retired?.name).toBe(record.displayName);
    expect(retired?.metadataPreserved).toBe(true);
  });

  it('says a retirement kept no snapshot rather than inventing one', () => {
    if (bare.length === 0) return;
    const retired = getRetiredModelMetadataById(bare[0]!.id);
    expect(retired?.metadataPreserved).toBe(false);
    expect(retired?.name).toBe(bare[0]!.id);
    expect(retired?.provider).toBeUndefined();
  });

  it('returns null for a live model and for an id nothing knows', () => {
    expect(getRetiredModelMetadataById('not-a-model-id')).toBeNull();
    expect(getRetiredModelMetadataById(null)).toBeNull();
    expect(getRetiredModelMetadataById('  ')).toBeNull();
  });

  it('names a stored row from the live catalogue first, then the retirement record', () => {
    const record = preserved[0]!;
    expect(modelDisplayNameById(record.id)).toBe(record.displayName);
    expect(modelDisplayNameById('not-a-model-id')).toBe('not-a-model-id');
    expect(modelDisplayNameById(null)).toBeNull();
  });
});

describe('retired model successor and notice', () => {
  const succeeded = preserved.filter((record) => record.replacedBy);

  it('has a retirement with a named successor to read', () => {
    expect(succeeded.length).toBeGreaterThan(0);
  });

  it('resolves every named successor to a model the live catalogue has', () => {
    const unresolved = succeeded
      .filter((record) => {
        const successor = resolveRetiredModelSuccessor(record.id);
        return !successor || !getModelMetadataById(successor);
      })
      .map((record) => record.id);
    expect(unresolved).toEqual([]);
  });

  it('names the successor in one line only when the surface can offer it', () => {
    const record = succeeded[0]!;
    const successorName = getModelMetadataById(resolveRetiredModelSuccessor(record.id)!)!.name;
    const offered = describeRetiredModel(record.id, () => true);
    expect(offered?.text).toBe(
      `${record.displayName}, which this chat used, has been retired. Its successor is ${successorName}.`,
    );
    expect(offered?.text).not.toContain('\n');

    const withheld = describeRetiredModel(record.id, () => false);
    expect(withheld).toMatchObject({ successorId: null, successorName: null });
    expect(withheld?.text).toBe(`${record.displayName}, which this chat used, has been retired.`);
    expect(describeRetiredModel(record.id)?.successorId).toBeNull();
  });

  it('describes nothing for a model that was never retired', () => {
    expect(describeRetiredModel(listChatModels()[0]!.id, () => true)).toBeNull();
  });
});
