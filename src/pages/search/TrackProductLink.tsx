import { useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { extractApiError, trackProductUrl } from '../../lib/api';

export function TrackProductLink({ url }: { url: string }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const started = useRef(false);
  const { mutate, data, error } = useMutation({
    mutationFn: () => trackProductUrl(url, { autoCompare: false }),
    retry: false,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['products'] });
      void client.invalidateQueries({ queryKey: ['products-recent-home'] });
      void client.invalidateQueries({ queryKey: ['product-stats'] });
    },
  });

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    mutate();
  }, [mutate]);

  // Navigate only while this link is still active. A slow store response
  // must not redirect a user who has already started another search.
  useEffect(() => {
    if (data) navigate('/product/' + (data.product.slug || data.product.id) + '?autoCompare=1', { replace: true });
  }, [data, navigate]);

  if (!error) {
    return (
      <div role="status" className="flex items-center justify-center gap-3 py-16 text-sm text-slate-700">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        Checking the product link…
      </div>
    );
  }

  return (
    <section role="alert" className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-lg font-bold text-slate-900">Couldn’t read this product link</h1>
      <p className="mt-2 break-words text-sm text-slate-600">
        {extractApiError(error, 'Check the product URL or search by name.').message}
      </p>
      <div className="mt-5 flex items-center gap-4 text-sm font-semibold">
        <button type="button" className="rounded-lg bg-emerald-700 px-4 py-2 text-white hover:bg-emerald-800" onClick={() => mutate()}>
          Try again
        </button>
        <Link className="text-emerald-700 hover:underline" to="/search">Browse products</Link>
      </div>
    </section>
  );
}
