import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, ShieldCheck } from 'lucide-react';
import { api, extractApiError } from '../lib/api';

type Status = {
  enabled: boolean;
  reviewer: boolean;
  verifiedPhone: string | null;
} & ({ state: 'pending'; phone: string; link: string; expiresAt: string }
  | { state: 'idle' | 'expired' | 'rejected' });

const path = '/phone-verification';
const field = 'min-w-0 w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm focus:outline-emerald-600';
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50';
const secondary = 'rounded-lg border border-slate-200 px-3 py-2.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

function Reviewer() {
  const [sender, setSender] = useState('');
  const [message, setMessage] = useState('');
  const review = useMutation({
    mutationFn: async (decision: 'approve' | 'reject') => {
      const code = message.match(/\bCP-[0-9A-F]{16}\b/i)?.[0] ?? message.trim();
      await api.post(path + '/review', { sender, code, decision });
      return decision;
    },
    onSuccess: () => { setSender(''); setMessage(''); },
  });
  const disabled = review.isPending || !sender.trim() || !message.trim();
  return (
    <div className="space-y-3">
      <p>Use the sender’s number from WhatsApp contact info. Only approve a code sent directly from that number.</p>
      <div className="flex flex-wrap gap-2">
        <input className={field} type="tel" aria-label="WhatsApp sender number" placeholder="Sender with country code"
          value={sender} disabled={review.isPending} onChange={e => { review.reset(); setSender(e.target.value); }} />
        <input className={field + ' flex-auto'} aria-label="WhatsApp request code" placeholder="Paste message or CP-… code"
          value={message} disabled={review.isPending} onChange={e => { review.reset(); setMessage(e.target.value); }} />
        <button type="button" className={primary} disabled={disabled} onClick={() => review.mutate('approve')}>Approve</button>
        <button type="button" className={secondary} disabled={disabled} onClick={() => review.mutate('reject')}>Reject</button>
      </div>
      {review.isSuccess && <p role="status">Request {review.data === 'approve' ? 'approved' : 'rejected'}.</p>}
      {review.error && <p role="alert" className="text-rose-700">{extractApiError(review.error).message}</p>}
    </div>
  );
}

export default function PhoneVerification({ userId }: { userId: string }) {
  const [phone, setPhone] = useState('');
  const client = useQueryClient();
  const queryKey = ['phone-verification', userId];
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: async ({ signal }) => (await api.get<Status>(path, { signal })).data,
    gcTime: 0,
    retry: false,
    refetchInterval: query => query.state.data?.state === 'pending' ? 30_000 : false,
  });
  const change = useMutation({
    mutationFn: async (action: 'request' | 'clear') => action === 'request'
      ? (await api.post<Status>(path + '/request', { phone })).data
      : (await api.delete<Status>(path)).data,
    onSuccess: async updated => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, updated);
      setPhone('');
    },
    onError: () => { void refetch(); },
  });
  const issue = change.error || error;
  return (
    <section id="phone-verification" className="mb-6 space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-emerald-600" />
        <h2 className="font-bold text-base text-slate-900">{data?.reviewer ? 'Review WhatsApp requests' : 'WhatsApp phone verification'}</h2>
        {data && !data.reviewer && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
          {data.verifiedPhone ? 'Verified' : data.state === 'pending' ? 'Awaiting review' : 'Optional'}
        </span>}
        <details className="ml-auto text-xs">
          <summary className="cursor-pointer">Account ID</summary>
          <code className="select-all break-all">{userId}</code>
        </details>
      </div>
      {issue && <p role="alert" className="text-rose-700">{extractApiError(issue).message}</p>}
      {!data ? (error ? <button type="button" className={secondary} onClick={() => void refetch()}>Retry</button> : <p>Checking status…</p>)
        : data.reviewer ? <Reviewer />
        : data.verifiedPhone ? (
          <div className="flex flex-wrap items-center gap-3">
            <strong className="tabular-nums text-slate-900">+{data.verifiedPhone}</strong>
            <button type="button" className={secondary} disabled={change.isPending}
              onClick={() => { if (window.confirm('Remove this verified number from your account?')) change.mutate('clear'); }}>Remove number</button>
          </div>
        ) : !data.enabled ? <p>Manual review is unavailable. You can still share deals on WhatsApp.</p>
        : data.state === 'pending' ? (
          <div className="space-y-3">
            <p>Open WhatsApp on <strong>+{data.phone}</strong> and tap Send. Keep the code in the message. A reviewer will check the sender. Expires {new Date(data.expiresAt).toLocaleString()}.</p>
            <div className="flex flex-wrap gap-2">
              {data.link.startsWith('https://wa.me/') && <a href={data.link} target="_blank" rel="noopener noreferrer" className={primary}>
                <MessageCircle size={16} /> Open WhatsApp
              </a>}
              <button type="button" className={secondary} onClick={() => void refetch()}>Check status</button>
              <button type="button" className={secondary} disabled={change.isPending} onClick={() => change.mutate('clear')}>Cancel request</button>
            </div>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={e => { e.preventDefault(); if (!change.isPending) change.mutate('request'); }}>
            {data.state !== 'idle' && <p role="status">Your last request was {data.state}. You can start again.</p>}
            <p>Send a message from your number for manual approval. This won’t subscribe you to alerts.</p>
            <div className="flex flex-wrap gap-2">
              <input className={field} aria-label="Your WhatsApp number" type="tel" autoComplete="tel" required maxLength={25}
                placeholder="+91 Mobile number" value={phone} onChange={e => setPhone(e.target.value)} />
              <button className={primary} disabled={change.isPending} type="submit">Request verification</button>
            </div>
          </form>
        )}
    </section>
  );
}
