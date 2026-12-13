import { z } from 'zod';

/**
 * Plain-English validation messages for every schema, instead of Zod's defaults like
 * "String must contain at least 2 character(s)". Messages set on a schema still win.
 */
const friendly: z.ZodErrorMap = (issue, ctx) => {
  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      if (issue.received === 'undefined' || issue.received === 'null') return { message: 'This is required' };
      break;
    case z.ZodIssueCode.too_small:
      if (issue.type === 'string') {
        return { message: Number(issue.minimum) <= 1 ? 'This is required' : `Enter at least ${issue.minimum} characters` };
      }
      if (issue.type === 'number') return { message: `Must be at least ${issue.minimum}` };
      break;
    case z.ZodIssueCode.too_big:
      if (issue.type === 'string') return { message: `Keep it under ${Number(issue.maximum) + 1} characters` };
      if (issue.type === 'number') return { message: `Must be ${issue.maximum} or less` };
      break;
    case z.ZodIssueCode.invalid_string:
      if (issue.validation === 'email') return { message: 'Enter a valid email address' };
      if (issue.validation === 'url') return { message: 'Enter a full link, starting with https://' };
      break;
    case z.ZodIssueCode.invalid_enum_value:
      return { message: 'Choose one of the options' };
  }
  return { message: ctx.defaultError };
};

z.setErrorMap(friendly);
