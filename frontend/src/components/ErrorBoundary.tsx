import React from 'react';
import { Button } from './Button';

type ErrorBoundaryProps = {
  children: React.ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
};

export default class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, _info: React.ErrorInfo) {
    console.error('Unhandled UI error:', error);
  }

  handleReload = () => {
    window.location.href = '/login';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="login-page">
          <div className="login-wrapper">
            <div className="login-card" style={{ textAlign: 'center' }}>
              <h2 className="login-card-title">Terjadi Gangguan Tampilan</h2>
              <p className="login-card-subtitle">
                Maaf, halaman mengalami kendala. Silakan kembali ke halaman masuk.
              </p>
              <Button type="button" className="btn-primary" onClick={this.handleReload}>
                Kembali ke Login
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
