import React, { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { RootState } from '../../store';
import { buildShareUrl, SharePayload } from '../../utils/shareLink';

interface ShareLinkButtonProps {
  /** The tab and its current settings, read when the button is pressed. */
  getPayload: () => SharePayload;
}

/**
 * "Copy link to these settings": puts a link with the tab's settings (not its
 * results) on the clipboard. If the browser does not allow that, the link is
 * shown in a box to copy by hand. The page URL itself is never changed.
 */
const ShareLinkButton: React.FC<ShareLinkButtonProps> = ({ getPayload }) => {
  const [copied, setCopied] = useState(false);
  const [manualLink, setManualLink] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const advanced = useSelector((state: RootState) => state.ui.advanced);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(id);
  }, [copied]);

  useEffect(() => {
    if (manualLink && inputRef.current) inputRef.current.select();
  }, [manualLink]);

  const copy = async () => {
    // In Advanced mode the link also opens Advanced mode
    const link = buildShareUrl(advanced ? { ...getPayload(), advanced: true } : getPayload());
    try {
      if (!navigator.clipboard || !window.isSecureContext) throw new Error('no clipboard');
      await navigator.clipboard.writeText(link);
      setManualLink(null);
      setCopied(true);
    } catch {
      setCopied(false);
      setManualLink(link);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={copy}
        className="w-full bg-white border border-primary text-primary px-4 py-2 rounded hover:bg-blue-50 transition-colors"
      >
        {copied ? 'Link copied' : 'Copy link to these settings'}
      </button>
      {copied && (
        <p className="text-xs text-gray-500 mt-1">
          The link opens this tab with these settings. Results are not included: press Run Simulation.
        </p>
      )}
      {manualLink && (
        <div className="mt-2">
          <label htmlFor="share-link-text" className="block text-xs text-gray-600 mb-1">
            Copy this link (Ctrl+C or Cmd+C):
          </label>
          <input
            id="share-link-text"
            ref={inputRef}
            readOnly
            value={manualLink}
            onFocus={(e) => e.target.select()}
            className="w-full px-2 py-1 border rounded text-xs"
          />
        </div>
      )}
    </div>
  );
};

export default ShareLinkButton;
