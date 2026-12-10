import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ModalBackdrop, ModalContainer, ModalHeader, ModalBody, ModalFooter } from './ui/Dialog';
import { Button } from './ui/Primitives';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  shareUrl: string;
}

export const ShareModal: React.FC<ShareModalProps> = ({ isOpen, onClose, shareUrl }) => {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy", err);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <ModalBackdrop onClick={onClose} className="z-[100]">
          <ModalContainer>
            <ModalHeader>
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary !text-[18px]">share</span>
                <h3 className="font-medium text-white text-base">Share Zcene</h3>
              </div>
              <button 
                onClick={onClose}
                className="text-zinc-500 hover:text-white transition-colors p-1"
              >
                <span className="material-symbols-outlined !text-[18px]">close</span>
              </button>
            </ModalHeader>

            <ModalBody className="space-y-4">
              <p className="leading-relaxed">
                Anyone with the link can view this music discovery journey.
              </p>

              <div className="relative flex items-center gap-3 bg-zinc-950 border border-zinc-800 rounded-xl p-3 overflow-hidden group">
                <span className="material-symbols-outlined text-zinc-500 !text-[18px]">link</span>
                <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
                  readOnly 
                  value={shareUrl}
                  className="flex-1 bg-transparent text-zinc-300 text-sm outline-none font-mono truncate"
                />
                <button 
                  onClick={handleCopy}
                  className={`h-8 px-3 inline-flex items-center justify-center rounded-xl text-xs font-semibold transition-all ${
                    copied 
                    ? 'bg-[#10b981] text-brand-black' 
                    : 'bg-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-700'
                  }`}
                >
                  {copied ? 'Copied!' : 'Copy'}
                </button>
              </div>
            </ModalBody>

            <ModalFooter>
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={onClose}
              >
                Done
              </Button>
            </ModalFooter>
          </ModalContainer>
        </ModalBackdrop>
      )}
    </AnimatePresence>
  );
};
