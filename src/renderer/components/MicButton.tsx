interface Props {
  onClick: () => void;
  listening: boolean;
  big?: boolean;
  label?: string;
}

export default function MicButton({ onClick, listening, big, label }: Props) {
  return (
    <div className={'mic-wrap' + (big ? ' big' : '')}>
      <button
        type="button"
        className={'mic-btn' + (listening ? ' listening' : '')}
        onClick={onClick}
        title={listening ? 'Listening...' : 'Speak to Aira'}
        aria-label={listening ? 'Listening' : 'Speak to Aira'}
        aria-pressed={listening}
      >
        <svg viewBox="0 0 24 24" width={big ? 40 : 20} height={big ? 40 : 20} aria-hidden="true">
          <path
            d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z"
            fill="currentColor"
          />
        </svg>
        {listening && <span className="mic-ring" aria-hidden="true" />}
      </button>
      {label && <div className="mic-label">{listening ? 'Listening... speak now' : label}</div>}
    </div>
  );
}
