import { readJsonResponse } from './readJsonResponse';

const CUSTOMER_PROFILE_URL = "/api/auth/customer-address";

export interface CustomerProfile {
  deliveryAddress: string;
  city: string;
  country: string;
  latitude?: number | null;
  longitude?: number | null;
}

interface CustomerProfileResponse extends CustomerProfile {
  error?: string;
}

async function requestCustomerProfile<T = CustomerProfileResponse>(token: string, init?: RequestInit, path = ''): Promise<T> {
  const response = await fetch(CUSTOMER_PROFILE_URL + path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...init?.headers,
    },
  });
  const body = await readJsonResponse(response, 'Customer profile request');

  if (!response.ok) {
    const message = typeof body === "object" && body !== null && "error" in body
      && typeof body.error === "string"
      ? body.error
      : `Customer profile request failed with HTTP ${response.status}.`;
    throw new Error(message);
  }

  return body as T;
}

export type AddressOption = CustomerProfile & { postcode: string };

export function lookupAddress(token: string, deliveryAddress: string, signal: AbortSignal, verify: true): Promise<CustomerProfile>;
export function lookupAddress(token: string, deliveryAddress: string, signal: AbortSignal, verify?: false): Promise<AddressOption[]>;
export function lookupAddress(token: string, deliveryAddress: string, signal: AbortSignal, verify = false) {
  return requestCustomerProfile<CustomerProfile | AddressOption[]>(token, {
    method: 'POST', signal, body: JSON.stringify({ deliveryAddress, verify }),
  }, '/lookup');
}

export async function getCustomerProfile(token: string): Promise<CustomerProfile> {
  const result = await requestCustomerProfile(token);
  return {
    deliveryAddress: result.deliveryAddress,
    city: result.city,
    country: result.country,
    latitude: result.latitude,
    longitude: result.longitude,
  };
}

export async function saveCustomerProfile(token: string, profile: CustomerProfile): Promise<CustomerProfile> {
  const result = await requestCustomerProfile(token, {
    method: "PUT",
    body: JSON.stringify(profile),
  });
  return {
    deliveryAddress: result.deliveryAddress,
    city: result.city,
    country: result.country,
    latitude: result.latitude,
    longitude: result.longitude,
  };
}
