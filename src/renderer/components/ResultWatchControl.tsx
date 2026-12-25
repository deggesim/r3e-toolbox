import { Alert, Button, Spinner } from "react-bootstrap";
import type { ResultWatcherState } from "../hooks/useResultWatcher";

interface ResultWatchControlProps {
  readonly watcher: ResultWatcherState;
  readonly onStart: () => void;
  readonly onChooseFolder: () => void;
}

/** Start/stop control for the automatic import of finished races. */
const ResultWatchControl = ({
  watcher,
  onStart,
  onChooseFolder,
}: ResultWatchControlProps) => {
  if (watcher.directory) {
    return (
      <Alert variant="secondary" className="py-2 mb-3">
        <div className="d-flex align-items-center justify-content-between gap-3">
          <span>
            <Spinner animation="border" size="sm" className="me-2" />
            Waiting for the next race to finish
          </span>
          <Button variant="secondary" size="sm" onClick={watcher.stop}>
            Stop
          </Button>
        </div>
        <small className="text-break">{watcher.directory}</small>
      </Alert>
    );
  }

  return (
    <div className="mb-3">
      <Button variant="primary" onClick={onStart}>
        Import new races automatically
      </Button>
      {watcher.error && (
        <Alert variant="danger" className="mt-3 mb-0">
          <div className="text-break mb-2">{watcher.error}</div>
          <Button variant="secondary" size="sm" onClick={onChooseFolder}>
            Choose folder…
          </Button>
        </Alert>
      )}
    </div>
  );
};

export default ResultWatchControl;
