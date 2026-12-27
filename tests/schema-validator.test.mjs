import assert from 'node:assert/strict';
import test from 'node:test';
import { validateJsonSchema } from '../src/schema/validator.mjs';

test('validates primitive types, union types, const, and enum', () => {
  const schema = {
    type: 'object',
    required: ['name', 'count', 'nullable'],
    additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 2, maxLength: 10, pattern: '^[a-z]+$' },
      count: { type: 'integer', minimum: 1, maximum: 5 },
      nullable: { type: ['string', 'null'], pattern: '^https://' },
      kind: { const: 'v1' },
      tier: { enum: ['a', 'b'] },
    },
  };

  assert.deepEqual(
    validateJsonSchema({ name: 'alpha', count: 3, nullable: null, kind: 'v1', tier: 'a' }, schema),
    [],
  );

  const errors = validateJsonSchema(
    { name: 'A', count: 1.5, nullable: 'http://bad', kind: 'v2', tier: 'c', extra: true },
    schema,
  );
  assert.ok(errors.some((e) => e.includes('$.name') && e.includes('minLength')));
  assert.ok(errors.some((e) => e.includes('$.name') && e.includes('pattern')));
  assert.ok(errors.some((e) => e.includes('$.count') && e.includes('expected integer')));
  assert.ok(errors.some((e) => e.includes('$.nullable') && e.includes('pattern')));
  assert.ok(errors.some((e) => e.includes('$.kind') && e.includes('constant')));
  assert.ok(errors.some((e) => e.includes('$.tier') && e.includes('enum')));
  assert.ok(errors.some((e) => e.includes('$.extra') && e.includes('not allowed')));
});

test('validates arrays with uniqueItems (key-order insensitive), minItems, and prefixItems', () => {
  const schema = {
    type: 'array',
    minItems: 2,
    uniqueItems: true,
    items: { type: 'object' },
  };

  assert.deepEqual(validateJsonSchema([{ a: 1, b: 2 }, { a: 1, b: 3 }], schema), []);

  const dupErrors = validateJsonSchema([{ a: 1, b: 2 }, { b: 2, a: 1 }], schema);
  assert.equal(dupErrors.length, 1);
  assert.match(dupErrors[0], /uniqueItems/);

  const tupleSchema = {
    type: 'array',
    prefixItems: [{ type: 'string' }, { type: 'integer' }],
    items: { type: 'boolean' },
  };
  assert.deepEqual(validateJsonSchema(['ok', 42, true], tupleSchema), []);
  assert.equal(validateJsonSchema(['ok', 'no', 1], tupleSchema).length, 2);
});

test('validates $ref resolution, oneOf, anyOf, allOf, not, and if/then/else', () => {
  const schema = {
    $defs: {
      nonEmpty: { type: 'string', minLength: 1 },
    },
    type: 'object',
    properties: {
      choice: {
        oneOf: [{ type: 'null' }, { $ref: '#/$defs/nonEmpty' }],
      },
      either: {
        anyOf: [{ type: 'integer' }, { type: 'boolean' }],
      },
      forbidden: {
        not: { const: 'banned' },
      },
      mode: { enum: ['strict', 'loose'] },
      threshold: { type: 'integer' },
    },
    allOf: [
      {
        if: { properties: { mode: { const: 'strict' } }, required: ['mode'] },
        then: { required: ['threshold'] },
      },
    ],
  };

  assert.deepEqual(
    validateJsonSchema({ choice: 'ok', either: true, forbidden: 'allowed', mode: 'strict', threshold: 5 }, schema),
    [],
  );
  assert.deepEqual(validateJsonSchema({ choice: null, either: 1, mode: 'loose' }, schema), []);

  const bad = validateJsonSchema({ choice: '', either: 'nope', forbidden: 'banned', mode: 'strict' }, schema);
  assert.ok(bad.some((e) => e.includes('$.choice') && e.includes('oneOf')));
  assert.ok(bad.some((e) => e.includes('$.either') && e.includes('anyOf')));
  assert.ok(bad.some((e) => e.includes('$.forbidden') && e.includes('not')));
  assert.ok(bad.some((e) => e.includes('missing required property "threshold"')));
});

test('validates formats (date, date-time, uri, email) and patternProperties', () => {
  const schema = {
    type: 'object',
    properties: {
      d: { type: 'string', format: 'date' },
      dt: { type: 'string', format: 'date-time' },
      u: { type: 'string', format: 'uri' },
      e: { type: 'string', format: 'email' },
      ext: {
        type: 'object',
        additionalProperties: false,
        patternProperties: {
          '^[a-z]+\\.[a-z]+$': { type: 'object' },
        },
      },
    },
  };

  assert.deepEqual(
    validateJsonSchema(
      {
        d: '2026-12-27',
        dt: '2026-12-27T12:00:00Z',
        u: 'https://blandskron.cl/docs',
        e: 'dev@blandskron.cl',
        ext: { 'com.acme': { flag: true } },
      },
      schema,
    ),
    [],
  );

  const bad = validateJsonSchema(
    {
      d: '2026-02-30',
      dt: '2026-12-27',
      u: 'not-a-uri',
      e: 'invalid-email',
      ext: { invalidKey: {} },
    },
    schema,
  );
  assert.equal(bad.length, 5);
});

test('guards against cyclic $ref definitions', () => {
  const cyclicSchema = {
    $defs: {
      loop: { $ref: '#/$defs/loop' },
    },
    $ref: '#/$defs/loop',
  };
  const errors = validateJsonSchema({}, cyclicSchema);
  assert.ok(errors.some((e) => e.includes('cyclic $ref')));
});
