// BioVault Content Script
// Detects login forms and injects BioVault login button

(function() {
  'use strict';

  let formObserver = null;
  let injectedButtons = new Set();

  // Initialize content script
  function init() {
    console.log('BioVault content script initialized');
    scanForLoginForms();
    observeFormChanges();
    setupMessageListener();
  }

  // Scan page for login forms
  function scanForLoginForms() {
    const forms = document.querySelectorAll('form');

    forms.forEach(form => {
      const passwordField = form.querySelector('input[type="password"]');
      const usernameField = findUsernameField(form);

      if (passwordField && usernameField && !isFormInjected(form)) {
        injectBioVaultButton(form, usernameField, passwordField);
        setupFormSubmitListener(form, usernameField, passwordField);
      }
    });
  }

  // Find username field in form
  function findUsernameField(form) {
    // Look for common username field patterns
    const selectors = [
      'input[type="email"]',
      'input[type="text"][name*="email" i]',
      'input[type="text"][name*="username" i]',
      'input[type="text"][name*="user" i]',
      'input[type="text"][id*="email" i]',
      'input[type="text"][id*="username" i]',
      'input[type="text"][id*="user" i]',
      'input[autocomplete="username"]',
      'input[autocomplete="email"]'
    ];

    for (const selector of selectors) {
      const field = form.querySelector(selector);
      if (field) return field;
    }

    // Fallback: find first text input before password field
    const textInputs = form.querySelectorAll('input[type="text"]');
    return textInputs.length > 0 ? textInputs[0] : null;
  }

  // Check if form already has BioVault button
  function isFormInjected(form) {
    return injectedButtons.has(form) || form.querySelector('.biovault-button-container');
  }

  // Inject BioVault login button
  function injectBioVaultButton(form, usernameField, passwordField) {
    const container = document.createElement('div');
    container.className = 'biovault-button-container';
    container.style.cssText = `
      margin: 10px 0;
      padding: 10px;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(102, 126, 234, 0.3);
    `;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'biovault-login-button';
    button.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style="vertical-align: middle; margin-right: 8px;">
        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z" fill="white"/>
      </svg>
      Login with BioVault
    `;
    button.style.cssText = `
      width: 100%;
      padding: 12px 20px;
      background: white;
      color: #667eea;
      border: none;
      border-radius: 6px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.3s ease;
      display: flex;
      align-items: center;
      justify-content: center;
    `;

    button.onmouseover = () => {
      button.style.transform = 'translateY(-2px)';
      button.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.15)';
    };

    button.onmouseout = () => {
      button.style.transform = 'translateY(0)';
      button.style.boxShadow = 'none';
    };

    button.onclick = () => handleBioVaultLogin(usernameField, passwordField);

    container.appendChild(button);

    // Insert button before password field or at the end of form
    if (passwordField.parentElement) {
      passwordField.parentElement.insertBefore(container, passwordField);
    } else {
      form.insertBefore(container, form.firstChild);
    }

    injectedButtons.add(form);
  }

  // Handle BioVault login button click
  async function handleBioVaultLogin(usernameField, passwordField) {
    try {
      const domain = extractDomain(window.location.hostname);

      // Show loading state
      const button = document.querySelector('.biovault-login-button');
      const originalText = button.innerHTML;
      button.innerHTML = '<span style="display: inline-block; animation: spin 1s linear infinite;">⟳</span> Loading...';
      button.disabled = true;

      // Request credentials from background script
      chrome.runtime.sendMessage(
        { action: 'getCredentials', domain: domain },
        (response) => {
          button.innerHTML = originalText;
          button.disabled = false;

          if (response && response.success && response.credentials.length > 0) {
            // If multiple credentials, show selection
            if (response.credentials.length > 1) {
              showCredentialSelection(response.credentials, usernameField, passwordField);
            } else {
              // Auto-fill with the single credential
              fillCredentials(response.credentials[0], usernameField, passwordField);
            }
          } else {
            showNotification('No saved credentials found for this site', 'info');
            // Request biometric authentication from mobile device
            requestBiometricAuth(domain, usernameField, passwordField);
          }
        }
      );
    } catch (error) {
      console.error('Error during BioVault login:', error);
      showNotification('Failed to retrieve credentials', 'error');
    }
  }

  // Show credential selection dialog
  function showCredentialSelection(credentials, usernameField, passwordField) {
    const overlay = document.createElement('div');
    overlay.className = 'biovault-overlay';
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.5);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 999999;
    `;

    const dialog = document.createElement('div');
    dialog.style.cssText = `
      background: white;
      border-radius: 12px;
      padding: 24px;
      max-width: 400px;
      width: 90%;
      box-shadow: 0 10px 40px rgba(0, 0, 0, 0.2);
    `;

    const title = document.createElement('h3');
    title.textContent = 'Select Account';
    title.style.cssText = `
      margin: 0 0 16px 0;
      color: #333;
      font-size: 18px;
    `;

    dialog.appendChild(title);

    credentials.forEach(cred => {
      const item = document.createElement('div');
      item.style.cssText = `
        padding: 12px;
        margin: 8px 0;
        border: 1px solid #e0e0e0;
        border-radius: 8px;
        cursor: pointer;
        transition: all 0.2s;
      `;

      item.innerHTML = `
        <div style="font-weight: 600; color: #333;">${cred.username}</div>
        <div style="font-size: 12px; color: #666; margin-top: 4px;">${cred.website || window.location.hostname}</div>
      `;

      item.onmouseover = () => {
        item.style.background = '#f5f5f5';
        item.style.borderColor = '#667eea';
      };

      item.onmouseout = () => {
        item.style.background = 'white';
        item.style.borderColor = '#e0e0e0';
      };

      item.onclick = () => {
        fillCredentials(cred, usernameField, passwordField);
        document.body.removeChild(overlay);
      };

      dialog.appendChild(item);
    });

    const cancelButton = document.createElement('button');
    cancelButton.textContent = 'Cancel';
    cancelButton.style.cssText = `
      width: 100%;
      padding: 10px;
      margin-top: 16px;
      background: #f5f5f5;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      font-size: 14px;
    `;
    cancelButton.onclick = () => document.body.removeChild(overlay);

    dialog.appendChild(cancelButton);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
  }

  // Fill credentials into form fields
  function fillCredentials(credential, usernameField, passwordField) {
    if (usernameField) {
      usernameField.value = credential.username;
      usernameField.dispatchEvent(new Event('input', { bubbles: true }));
      usernameField.dispatchEvent(new Event('change', { bubbles: true }));
    }

    if (passwordField) {
      passwordField.value = credential.password;
      passwordField.dispatchEvent(new Event('input', { bubbles: true }));
      passwordField.dispatchEvent(new Event('change', { bubbles: true }));
    }

    showNotification('Credentials filled successfully!', 'success');
  }

  // Request biometric authentication
  function requestBiometricAuth(domain, usernameField, passwordField) {
    chrome.runtime.sendMessage(
      { action: 'requestBiometricAuth', domain: domain },
      (response) => {
        if (response && response.success) {
          showNotification('Biometric authentication requested. Check your mobile device.', 'info');
        }
      }
    );
  }

  // Setup form submit listener to save credentials
  function setupFormSubmitListener(form, usernameField, passwordField) {
    form.addEventListener('submit', () => {
      setTimeout(() => {
        const username = usernameField?.value;
        const password = passwordField?.value;

        if (username && password) {
          const domain = extractDomain(window.location.hostname);

          // Send credentials to background script
          chrome.runtime.sendMessage({
            action: 'saveCredentials',
            data: {
              domain: domain,
              username: username,
              password: password,
              website: window.location.hostname
            }
          }, (response) => {
            if (response && response.success) {
              console.log('Credentials saved successfully');
            }
          });
        }
      }, 100);
    });
  }

  // Extract domain from hostname
  function extractDomain(hostname) {
    const parts = hostname.split('.');
    if (parts.length >= 2) {
      return parts.slice(-2).join('.');
    }
    return hostname;
  }

  // Show notification
  function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = 'biovault-notification';
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      padding: 16px 20px;
      background: ${type === 'success' ? '#4caf50' : type === 'error' ? '#f44336' : '#2196f3'};
      color: white;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      z-index: 999999;
      font-size: 14px;
      animation: slideIn 0.3s ease;
    `;

    notification.textContent = message;
    document.body.appendChild(notification);

    setTimeout(() => {
      notification.style.animation = 'slideOut 0.3s ease';
      setTimeout(() => {
        if (notification.parentElement) {
          document.body.removeChild(notification);
        }
      }, 300);
    }, 3000);
  }

  // Observe DOM changes for dynamically added forms
  function observeFormChanges() {
    formObserver = new MutationObserver(() => {
      scanForLoginForms();
    });

    formObserver.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  // Setup message listener
  function setupMessageListener() {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'scanForForms') {
        scanForLoginForms();
        sendResponse({ success: true });
      }
    });
  }

  // Add CSS animations
  const style = document.createElement('style');
  style.textContent = `
    @keyframes slideIn {
      from {
        transform: translateX(100%);
        opacity: 0;
      }
      to {
        transform: translateX(0);
        opacity: 1;
      }
    }

    @keyframes slideOut {
      from {
        transform: translateX(0);
        opacity: 1;
      }
      to {
        transform: translateX(100%);
        opacity: 0;
      }
    }

    @keyframes spin {
      from {
        transform: rotate(0deg);
      }
      to {
        transform: rotate(360deg);
      }
    }
  `;
  document.head.appendChild(style);

  // Initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
