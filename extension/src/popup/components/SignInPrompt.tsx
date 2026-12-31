import React from 'react';

export const SignInPrompt: React.FC = () => (
  <div className="bg-[#0c1016] text-[#e7e9ea] p-6 flex flex-col gap-4 text-center">
    <div>
      <span className="text-4xl" aria-hidden="true">
        ☁️
      </span>
      <h2 className="text-lg font-bold mt-2">Sign in to Bluesky</h2>
      <p className="text-sm text-[#8a9aa9] mt-1">
        CardCast uses the account you're signed in to on bsky.app. Sign in
        there, then open CardCast again.
      </p>
    </div>
    <button
      type="button"
      onClick={() => chrome.tabs.create({ url: 'https://bsky.app/' })}
      className="w-full py-2 rounded-full bg-[#0085ff] text-[#0c1016] text-sm font-semibold"
    >
      Open Bluesky
    </button>
  </div>
);
