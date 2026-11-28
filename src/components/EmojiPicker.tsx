import {motion} from 'motion/react';
import React, {useState} from 'react';

const EMOJI_CATEGORIES = [
  {
    name: 'Civic',
    emojis: ['👍', '✅', '🙏', '🇰🇪', '📄', '🪪', '🛂', '🧾', '🚗', '🏥', '🏢', '⚖️', '💬', '📌', '🔔', '✨'],
  },
  {
    name: 'Faces',
    emojis: ['😀', '😊', '😄', '🙌', '👏', '🤝', '💡', '❤️', '🎉', '👌', '😅', '🤔', '😌', '🫡', '🥳', '💯'],
  },
  {
    name: 'Office',
    emojis: ['⏱️', '📅', '📍', '📞', '📧', '📎', '🔒', '🛡️', '📁', '📸', '🎙️', '⚡', '🟢', '🟡', '🔴', '🚀'],
  },
];

export const QUICK_REACTIONS = ['👍', '✅', '🙏', '❤️', '📄', '🎉'];

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

export const EmojiPicker: React.FC<EmojiPickerProps> = ({onSelect, onClose}) => {
  const [activeTab, setActiveTab] = useState(0);

  return (
    <motion.div
      initial={{opacity: 0, y: 8, scale: 0.96}}
      animate={{opacity: 1, y: 0, scale: 1}}
      exit={{opacity: 0, y: 8, scale: 0.96}}
      transition={{duration: 0.15}}
      className="w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg"
    >
      <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
        <div className="flex gap-1">
          {EMOJI_CATEGORIES.map((cat, idx) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => setActiveTab(idx)}
              className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                activeTab === idx
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-1.5 py-0.5 text-xs text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          Esc
        </button>
      </div>
      <div className="grid grid-cols-8 gap-1">
        {EMOJI_CATEGORIES[activeTab].emojis.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onSelect(emoji)}
            className="flex h-8 w-8 items-center justify-center rounded-md text-lg transition hover:bg-slate-100 active:scale-90"
          >
            {emoji}
          </button>
        ))}
      </div>
    </motion.div>
  );
};
