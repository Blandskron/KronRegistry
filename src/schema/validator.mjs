/**
 * Pure, zero-dependency JSON Schema Draft 2020-12 subset validator.
 * Designed for deterministic contract verification across KronRegistry schemas.
 */

const REGEX_CACHE = new Map();
const MAX_REGEX_CACHE_SIZE = 2048;

function getCompiledRegex(pattern) {
  let cached = REGEX_CACHE.get(pattern);
  if (cached !== undefined) return cached;
  cached = new RegExp(pattern, 'u');
  if (REGEX_CACHE.size >= MAX_REGEX_CACHE_SIZE) {
    REGEX_CACHE.clear();
  }
  REGEX_CACHE.set(pattern, cached);
  return cached;
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`).join(',')}}`;
}

function deepEqual(left, right) {
  return canonicalStringify(left) === canonicalStringify(right);
}

function getValueType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') {
    return Number.isInteger(value) ? 'integer' : 'number';
  }
  return typeof value;
}

function matchesType(value, expectedType) {
  if (expectedType === 'number') {
    return typeof value === 'number' && Number.isFinite(value);
  }
  if (expectedType === 'integer') {
    return typeof value === 'number' && Number.isInteger(value);
  }
  if (expectedType === 'object') {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }
  if (expectedType === 'array') {
    return Array.isArray(value);
  }
  if (expectedType === 'null') {
    return value === null;
  }
  return typeof value === expectedType;
}

function resolveJsonPointer(rootSchema, ref) {
  if (!ref.startsWith('#/')) {
    throw new Error(`Only local JSON Pointer references (#/...) are supported; got "${ref}"`);
  }
  const segments = ref
    .slice(2)
    .split('/')
    .map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'));

  let current = rootSchema;
  for (const segment of segments) {
    if (current === null || typeof current !== 'object' || !(segment in current)) {
      return undefined;
    }
    current = current[segment];
  }
  return current;
}

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidIsoDateTime(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    return false;
  }
  const datePart = value.slice(0, 10);
  if (!isValidIsoDate(datePart)) return false;
  return !Number.isNaN(Date.parse(value));
}

function isValidUri(value) {
  try {
    const parsed = new URL(value);
    return Boolean(parsed.protocol && parsed.host);
  } catch {
    return false;
  }
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validateFormat(value, format, path, errors) {
  if (format === 'date' && !isValidIsoDate(value)) {
    errors.push(`${path}: invalid date format "${value}"`);
  } else if (format === 'date-time' && !isValidIsoDateTime(value)) {
    errors.push(`${path}: invalid date-time format "${value}"`);
  } else if (format === 'uri' && !isValidUri(value)) {
    errors.push(`${path}: invalid URI format "${value}"`);
  } else if (format === 'email' && !isValidEmail(value)) {
    errors.push(`${path}: invalid email format "${value}"`);
  }
}

/**
 * Validates an instance against a JSON Schema Draft 2020-12 object.
 * @param {unknown} instance
 * @param {object} schema
 * @param {{ root?: object, path?: string, errors?: string[], refStack?: Set<string> }} [options]
 * @returns {string[]} List of validation error messages (empty when valid).
 */
export function validateJsonSchema(instance, schema, options = {}) {
  const root = options.root ?? schema;
  const path = options.path ?? '$';
  const errors = options.errors ?? [];
  const refStack = options.refStack ?? new Set();

  if (schema === true) return errors;
  if (schema === false) {
    errors.push(`${path}: value is disallowed by false schema`);
    return errors;
  }
  if (schema === null || typeof schema !== 'object') {
    errors.push(`${path}: invalid schema node`);
    return errors;
  }

  if (schema.$ref) {
    const refKey = `${path}::${schema.$ref}`;
    if (refStack.has(refKey)) {
      errors.push(`${path}: cyclic $ref detected for ${schema.$ref}`);
      return errors;
    }
    const target = resolveJsonPointer(root, schema.$ref);
    if (target === undefined) {
      errors.push(`${path}: unresolved $ref "${schema.$ref}"`);
    } else {
      const nextStack = new Set(refStack);
      nextStack.add(refKey);
      validateJsonSchema(instance, target, { root, path, errors, refStack: nextStack });
    }
  }

  if (Array.isArray(schema.allOf)) {
    for (const subschema of schema.allOf) {
      validateJsonSchema(instance, subschema, { root, path, errors, refStack });
    }
  }

  if (Array.isArray(schema.anyOf)) {
    const anyPassed = schema.anyOf.some(
      (subschema) => validateJsonSchema(instance, subschema, { root, path, errors: [], refStack }).length === 0,
    );
    if (!anyPassed) {
      errors.push(`${path}: value failed all branches of anyOf`);
    }
  }

  if (Array.isArray(schema.oneOf)) {
    const passingBranches = schema.oneOf.filter(
      (subschema) => validateJsonSchema(instance, subschema, { root, path, errors: [], refStack }).length === 0,
    ).length;
    if (passingBranches !== 1) {
      errors.push(`${path}: value matched ${passingBranches} branches of oneOf (expected exactly 1)`);
    }
  }

  if (schema.not !== undefined) {
    const notErrors = validateJsonSchema(instance, schema.not, { root, path, errors: [], refStack });
    if (notErrors.length === 0) {
      errors.push(`${path}: value must not match "not" schema`);
    }
  }

  if (schema.if !== undefined) {
    const ifMatched =
      validateJsonSchema(instance, schema.if, { root, path, errors: [], refStack }).length === 0;
    if (ifMatched && schema.then !== undefined) {
      validateJsonSchema(instance, schema.then, { root, path, errors, refStack });
    } else if (!ifMatched && schema.else !== undefined) {
      validateJsonSchema(instance, schema.else, { root, path, errors, refStack });
    }
  }

  if ('const' in schema && !deepEqual(instance, schema.const)) {
    errors.push(`${path}: expected constant value ${JSON.stringify(schema.const)}`);
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((candidate) => deepEqual(instance, candidate))) {
    errors.push(`${path}: value ${JSON.stringify(instance)} is not in enum [${schema.enum.map((v) => JSON.stringify(v)).join(', ')}]`);
  }

  if (schema.type !== undefined) {
    const expectedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!expectedTypes.some((expected) => matchesType(instance, expected))) {
      errors.push(`${path}: got type "${getValueType(instance)}", expected ${expectedTypes.join(' | ')}`);
      return errors;
    }
  }

  if (typeof instance === 'string') {
    if (schema.minLength !== undefined && instance.length < schema.minLength) {
      errors.push(`${path}: string length ${instance.length} is less than minLength ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && instance.length > schema.maxLength) {
      errors.push(`${path}: string length ${instance.length} exceeds maxLength ${schema.maxLength}`);
    }
    if (schema.pattern !== undefined) {
      let regex;
      try {
        regex = getCompiledRegex(schema.pattern);
      } catch {
        errors.push(`${path}: invalid regex pattern in schema "${schema.pattern}"`);
      }
      if (regex && !regex.test(instance)) {
        errors.push(`${path}: string "${instance}" does not match pattern ${schema.pattern}`);
      }
    }
    if (schema.format !== undefined) {
      validateFormat(instance, schema.format, path, errors);
    }
  }

  if (typeof instance === 'number' && Number.isFinite(instance)) {
    if (schema.minimum !== undefined && instance < schema.minimum) {
      errors.push(`${path}: number ${instance} is less than minimum ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && instance > schema.maximum) {
      errors.push(`${path}: number ${instance} exceeds maximum ${schema.maximum}`);
    }
    if (schema.exclusiveMinimum !== undefined && instance <= schema.exclusiveMinimum) {
      errors.push(`${path}: number ${instance} must be greater than ${schema.exclusiveMinimum}`);
    }
    if (schema.exclusiveMaximum !== undefined && instance >= schema.exclusiveMaximum) {
      errors.push(`${path}: number ${instance} must be less than ${schema.exclusiveMaximum}`);
    }
  }

  if (Array.isArray(instance)) {
    if (schema.minItems !== undefined && instance.length < schema.minItems) {
      errors.push(`${path}: array length ${instance.length} is less than minItems ${schema.minItems}`);
    }
    if (schema.maxItems !== undefined && instance.length > schema.maxItems) {
      errors.push(`${path}: array length ${instance.length} exceeds maxItems ${schema.maxItems}`);
    }
    if (schema.uniqueItems === true) {
      const seen = new Set();
      for (let i = 0; i < instance.length; i += 1) {
        const key = canonicalStringify(instance[i]);
        if (seen.has(key)) {
          errors.push(`${path}[${i}]: duplicate item violates uniqueItems`);
        } else {
          seen.add(key);
        }
      }
    }
    if (Array.isArray(schema.prefixItems)) {
      for (let i = 0; i < Math.min(instance.length, schema.prefixItems.length); i += 1) {
        validateJsonSchema(instance[i], schema.prefixItems[i], {
          root,
          path: `${path}[${i}]`,
          errors,
          refStack,
        });
      }
    }
    if (schema.items !== undefined) {
      const startIndex = Array.isArray(schema.prefixItems) ? schema.prefixItems.length : 0;
      for (let i = startIndex; i < instance.length; i += 1) {
        validateJsonSchema(instance[i], schema.items, {
          root,
          path: `${path}[${i}]`,
          errors,
          refStack,
        });
      }
    }
  }

  if (instance !== null && typeof instance === 'object' && !Array.isArray(instance)) {
    const keys = Object.keys(instance);

    if (schema.minProperties !== undefined && keys.length < schema.minProperties) {
      errors.push(`${path}: object has ${keys.length} properties, fewer than minProperties ${schema.minProperties}`);
    }
    if (schema.maxProperties !== undefined && keys.length > schema.maxProperties) {
      errors.push(`${path}: object has ${keys.length} properties, exceeding maxProperties ${schema.maxProperties}`);
    }

    if (Array.isArray(schema.required)) {
      for (const requiredKey of schema.required) {
        if (!Object.hasOwn(instance, requiredKey)) {
          errors.push(`${path}: missing required property "${requiredKey}"`);
        }
      }
    }

    if (schema.dependentRequired && typeof schema.dependentRequired === 'object') {
      for (const [triggerKey, neededKeys] of Object.entries(schema.dependentRequired)) {
        if (Object.hasOwn(instance, triggerKey)) {
          for (const neededKey of neededKeys) {
            if (!Object.hasOwn(instance, neededKey)) {
              errors.push(`${path}: property "${triggerKey}" requires property "${neededKey}"`);
            }
          }
        }
      }
    }

    const definedProps = schema.properties ?? {};
    const patternEntries = schema.patternProperties
      ? Object.entries(schema.patternProperties).map(([pattern, subschema]) => [
          getCompiledRegex(pattern),
          subschema,
        ])
      : [];

    for (const key of keys) {
      let matched = false;
      const childPath = `${path}.${key}`;

      if (Object.hasOwn(definedProps, key)) {
        matched = true;
        validateJsonSchema(instance[key], definedProps[key], {
          root,
          path: childPath,
          errors,
          refStack,
        });
      }

      for (const [regex, subschema] of patternEntries) {
        if (regex.test(key)) {
          matched = true;
          validateJsonSchema(instance[key], subschema, {
            root,
            path: childPath,
            errors,
            refStack,
          });
        }
      }

      if (!matched && schema.additionalProperties !== undefined) {
        if (schema.additionalProperties === false) {
          errors.push(`${childPath}: additional property "${key}" is not allowed`);
        } else if (typeof schema.additionalProperties === 'object') {
          validateJsonSchema(instance[key], schema.additionalProperties, {
            root,
            path: childPath,
            errors,
            refStack,
          });
        }
      }
    }
  }

  return errors;
}
