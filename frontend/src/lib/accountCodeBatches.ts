import { useEffect, useRef, useState } from 'react';
import { searchAccountCodes } from '../api/screens/accountCodes';
import type { AccountCodeResultRow, AccountCodesSearchRequest, AccountCodesSummary } from '../api/types';

type BatchResult = { rows: AccountCodeResultRow[]; summary: AccountCodesSummary };
type BatchState = { key: string; results: (BatchResult | 'failed')[]; busy: boolean };

export function useAccountCodeBatches(request: AccountCodesSearchRequest | null) {
  const { market, accountCodeTypeId, matchMode, codes } = request ?? {};
  const key = codes ? JSON.stringify({ market, accountCodeTypeId, matchMode, codes }) : '';
  const [state, setState] = useState<BatchState>({ key: '', results: [], busy: false });
  const stateRef = useRef(state);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) return;
    const settings = JSON.parse(key) as Pick<AccountCodesSearchRequest, 'codes' | 'market' | 'accountCodeTypeId' | 'matchMode'>;
    const batches = Array.from({ length: Math.ceil(settings.codes.length / 50) }, (_, index) =>
      settings.codes.slice(index * 50, (index + 1) * 50));
    const controller = new AbortController();
    const results = stateRef.current.key === key ? [...stateRef.current.results] : [];
    const publish = (busy: boolean) => {
      if (controller.signal.aborted) return;
      const next = { key, results: [...results], busy };
      stateRef.current = next;
      setState(next);
    };
    async function run() {
      publish(true);
      for (const [index, batch] of batches.entries()) {
        if (controller.signal.aborted) return;
        if (results[index] && results[index] !== 'failed') continue;
        try {
          const request: AccountCodesSearchRequest = {
            ...settings, searchKind: 'codes', codes: batch, clientQuery: '', page: 1,
            pageSize: 100, status: 'all', clientState: 'all', resultSearch: '',
          };
          const first = await searchAccountCodes(request, controller.signal);
          const rows = [...first.data];
          const pageCount = Math.ceil((first.totalCount ?? rows.length) / request.pageSize);
          for (let page = 2; page <= pageCount; page++) {
            const next = await searchAccountCodes({ ...request, page }, controller.signal);
            rows.push(...next.data);
          }
          results[index] = {
            rows: rows.map(row => ({ ...row, rowId: `${index}:${row.rowId}`, inputOrder: index * 50 + row.inputOrder })),
            summary: first.summary,
          };
        } catch {
          if (controller.signal.aborted) return;
          results[index] = 'failed';
        }
        publish(true);
      }
      publish(false);
    }
    void run();
    return () => controller.abort();
  }, [key, attempt]);

  const results = state.key === key ? state.results : [];
  const checked = results.reduce((sum, batch) => sum + (batch === 'failed' ? 0 : batch.summary.inputCount), 0);
  const found = results.reduce((sum, batch) => sum + (batch === 'failed' ? 0 : batch.summary.foundInputCount), 0);
  const missing = results.reduce((sum, batch) => sum + (batch === 'failed' ? 0 : batch.summary.missingInputCount), 0);
  const failed = results.flatMap((batch, index) => batch === 'failed' ? codes?.slice(index * 50, (index + 1) * 50) ?? [] : []);
  return {
    checked, found, missing, failed, busy: !!key && (state.key !== key || state.busy),
    rows: results.flatMap(batch => batch === 'failed' ? [] : batch.rows),
    retryFailed: () => setAttempt(value => value + 1),
    refresh: () => {
      stateRef.current = { key: '', results: [], busy: false };
      setAttempt(value => value + 1);
    },
  };
}
