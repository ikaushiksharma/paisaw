'use client';

import { Download, Share2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { fileName, saveFile } from '@/client/groups';
import { drawSummary } from '@/client/summary';
import { formatMoney } from '@/lib/money';
import { summarize } from '@/lib/summary';
import type { Group } from '@/lib/types';
import { Button, Empty, FormActions } from './ui';

type Picture = { file: File; url: string };

/** The group's final numbers as a picture, for the chat where everyone asks for them. */
export function ShareSummary({ group }: { group: Group }) {
  const summary = useMemo(() => summarize(group), [group]);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Drawn before anyone presses the button, because browsers only open the share menu straight from a tap.
  useEffect(() => {
    if (!summary) return undefined;
    let current = true;
    let url = '';
    drawSummary(group, summary)
      .then((blob) => {
        if (!current) return;
        url = URL.createObjectURL(blob);
        setPicture({ file: new File([blob], fileName(group, 'png'), { type: 'image/png' }), url });
      })
      .catch((problem: unknown) => {
        console.error(problem);
        if (current) setError('The picture couldn’t be made in this browser.');
      });
    return () => {
      current = false;
      URL.revokeObjectURL(url);
    };
  }, [group, summary]);

  if (!summary) return <Empty title="Nothing to share yet" text="Add an expense first." />;

  const canShare = picture && navigator.canShare?.({ files: [picture.file] });
  const share = async ({ file }: Picture) => {
    try {
      await navigator.share({ files: [file] });
    } catch (problem) {
      // Closing the share menu again is not a problem.
      if (problem instanceof DOMException && problem.name === 'AbortError') return;
      console.error(problem);
      setError('The share menu didn’t open. Download the picture instead.');
    }
  };
  const said = summary.payments.map(
    ({ from, to, amount }) => `${from} pays ${to} ${formatMoney(amount, group.currency)}`,
  );

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-2xl border border-line bg-sunken">
        {picture ? (
          // Made on this device, so there is nothing for Next's image service to do.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={picture.url}
            alt={`${formatMoney(summary.total, group.currency)} spent. ${said.join(', ') || 'Everyone is settled up'}.`}
            className="block w-full"
          />
        ) : (
          <div className="aspect-[4/5]" />
        )}
      </div>
      <FormActions error={error}>
        <Button
          look={canShare ? 'plain' : 'primary'}
          size="large"
          disabled={!picture}
          onClick={() => picture && saveFile(picture.file, picture.file.name)}
          className={canShare ? '' : 'flex-1'}
        >
          <Download className="size-4" aria-hidden /> Download
        </Button>
        {canShare && (
          <Button look="primary" size="large" onClick={() => void share(picture)} className="flex-1">
            <Share2 className="size-4" aria-hidden /> Share
          </Button>
        )}
      </FormActions>
    </div>
  );
}
