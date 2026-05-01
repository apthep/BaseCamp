import React from 'react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null, errorCount: 0 };
    this.resetTimer = null;
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error caught by boundary:', error, errorInfo);
    console.error('Error stack:', error.stack);
    console.error('Component stack:', errorInfo.componentStack);
    
    // Increment error count but DON'T auto-reset to prevent reload loops
    this.setState(prev => {
      const newCount = (prev.errorCount || 0) + 1;
      return { 
        errorCount: newCount,
        errorInfo: errorInfo.componentStack
      };
    });
  }

  componentWillUnmount() {
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
    }
  }

  render() {
    // If we've had too many errors, show a simple fallback
    if (this.state.hasError && this.state.errorCount >= 3) {
      return (
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'center', 
          height: '100vh',
          color: 'var(--text-primary)',
          flexDirection: 'column',
          gap: '20px',
          padding: '20px'
        }}>
          <h1>Dashboard Error</h1>
          <p>Please refresh the page</p>
          {this.state.error && (
            <details style={{ maxWidth: '600px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              <summary>Error Details</summary>
              <pre style={{ textAlign: 'left', overflow: 'auto', maxHeight: '200px' }}>
                {this.state.error.toString()}
                {this.state.errorInfo && `\n\n${this.state.errorInfo}`}
              </pre>
            </details>
          )}
          <button 
            onClick={() => window.location.reload()}
            style={{
              padding: '10px 20px',
              backgroundColor: 'var(--accent-cyan)',
              color: 'var(--bg-primary)',
              border: 'none',
              borderRadius: '5px',
              cursor: 'pointer'
            }}
          >
            Refresh
          </button>
        </div>
      );
    }

    // Otherwise, try to render children
    return this.props.children;
  }
}

export default ErrorBoundary;
