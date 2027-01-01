import { Component, type ReactNode } from "react";
import type { browserMonitor } from "../../../packages/observability/browser";

type Props = {
  monitor: ReturnType<typeof browserMonitor>;
  operation: number;
  trace?: string;
  children: ReactNode;
  fallback: ReactNode;
};

/** Mount around an approved subtree. Change the React key to retry. */
export class MonitoringBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    const { monitor, operation, trace } = this.props;
    // Omit React's component stack and retain only the failure flag in state.
    monitor.exception(operation, error, [], trace);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
