import {
  CountryCode,
  getCountries,
  getCountryCallingCode,
  getExampleNumber,
  parsePhoneNumberFromString,
  validatePhoneNumberLength
} from 'libphonenumber-js';
import mobileExamples from 'libphonenumber-js/examples.mobile.json';

export interface CountryPhoneOption {
  code: CountryCode;
  name: string;
  callingCode: string;
}

const PRIORITY_COUNTRIES: CountryCode[] = ['IN', 'US', 'GB', 'AE', 'SG', 'AU', 'CA', 'DE', 'FR', 'MY', 'TH'];
const regionNames = typeof Intl !== 'undefined' && (Intl as any).DisplayNames
  ? new Intl.DisplayNames(['en'], { type: 'region' })
  : null;

export const COUNTRY_PHONE_OPTIONS: CountryPhoneOption[] = getCountries()
  .map(code => ({
    code,
    name: regionNames?.of(code) || code,
    callingCode: `+${getCountryCallingCode(code)}`
  }))
  .sort((a, b) => {
    const ia = PRIORITY_COUNTRIES.indexOf(a.code);
    const ib = PRIORITY_COUNTRIES.indexOf(b.code);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.name.localeCompare(b.name);
  });

export function getCountryCallingPrefix(country: CountryCode): string {
  return `+${getCountryCallingCode(country)}`;
}

export interface PhoneValidationResult {
  national: string;
  e164: string;
  valid: boolean;
  error?: string;
}

export function processPhoneInput(raw: string, country: CountryCode): PhoneValidationResult {
  const callingDigits = getCountryCallingCode(country);
  let trimmed = (raw || '').trim();

  // Support pasting full international number starting with +<callingCode>
  if (trimmed.startsWith(`+${callingDigits}`)) {
    trimmed = trimmed.slice(callingDigits.length + 1);
  }

  let digits = trimmed.replace(/\D/g, '');

  // Enforce country's maximum valid national number length using libphonenumber-js metadata
  const exampleLen = getExampleNumber(country, mobileExamples as any)?.nationalNumber?.length;
  if (exampleLen && digits.length > exampleLen) {
    digits = digits.slice(0, exampleLen);
  }
  while (digits.length > 0 && validatePhoneNumberLength(digits, country) === 'TOO_LONG') {
    digits = digits.slice(0, -1);
  }

  if (!digits) {
    return {
      national: '',
      e164: '',
      valid: false,
      error: `Phone number is required (${country} +${callingDigits}).`
    };
  }

  const lenCheck = validatePhoneNumberLength(digits, country);
  const parsed = parsePhoneNumberFromString(digits, country);
  if (parsed && parsed.isValid()) {
    return {
      national: digits,
      e164: parsed.number,
      valid: true
    };
  }

  const countryName = regionNames?.of(country) || country;
  if (lenCheck === 'TOO_SHORT') {
    return {
      national: digits,
      e164: '',
      valid: false,
      error: `Phone number is too short for ${countryName} (+${callingDigits}).`
    };
  }

  return {
    national: digits,
    e164: '',
    valid: false,
    error: `Enter a valid ${countryName} (+${callingDigits}) phone number.`
  };
}
