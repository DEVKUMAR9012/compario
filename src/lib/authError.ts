import { extractApiError } from './api';

export function getAuthErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  return extractApiError(err, fallback).message;
}
