  // A Save/Preview/Confirm handler is asynchronous: until its request settles a
  // second click (or Enter) would send the same write again and race the first
  // on the server. Wraps such a handler so the modal's action buttons are
  // disabled while its promise is pending and a re-entry is ignored. Every
  // action button is covered (Save and Confirm write the same entry); Cancel
  // stays usable. Mirrors ReaderShared.modal.guard (shared/modal.js).
  /**
   * @param {(this: any, event?: any) => any} handler
   * @returns {(this: any, event?: any) => any}
   */
  function zooGuard(handler) {
    return function(event) {
      var origin = event && (event.currentTarget || event.target);
      var scope = origin && origin.closest ? (origin.closest('.zd-modal, form') || origin) : null;
      if (scope && scope.getAttribute('data-zd-busy')) {
        if (event && event.preventDefault) event.preventDefault();
        return undefined;
      }
      var buttons = scope && scope.querySelectorAll
        ? Array.prototype.filter.call(scope.querySelectorAll('button'), function(button) {
            return !button.disabled && !button.hasAttribute('data-zd-modal-cancel');
          })
        : [];
      if (origin && origin.matches && origin.matches('button') && !origin.disabled && buttons.indexOf(origin) < 0) {
        buttons.push(origin);
      }
      if (scope) scope.setAttribute('data-zd-busy', '1');
      buttons.forEach(function(button) { button.disabled = true; });
      var release = function() {
        buttons.forEach(function(button) { button.disabled = false; });
        if (scope) scope.removeAttribute('data-zd-busy');
      };
      var result;
      try {
        result = handler.call(this, event);
      } catch (error) {
        release();
        throw error;
      }
      Promise.resolve(result).then(release, release);
      return result;
    };
  }


  // The modals live in the page's own DOM, so a page script can fill them and press their buttons.
  // A write therefore needs the user's own gesture. A button's click handler runs only for a
  // trusted click (a real click, or Enter/Space on the focused button); `button.click()` from the
  // page is not trusted.
  /**
   * @param {(this: any, event?: any) => any} handler
   * @returns {(this: any, event?: any) => any}
   */
  function zooUserOnly(handler) {
    return function(event) {
      if (!event || event.isTrusted !== true) return undefined;
      return handler.call(this, event);
    };
  }

  // A submit event cannot be checked that way: `form.requestSubmit()` and a scripted click on a
  // submit button both fire a trusted submit. So the form remembers the user's last trusted
  // submit gesture -- a click on one of its submit buttons, or Enter in it -- and a submit counts
  // only within ZOO_USER_SUBMIT_MS of one, once. Anything else is cancelled so the page does not
  // navigate.
  var ZOO_USER_SUBMIT_MS = 1000;
  /**
   * @param {{addEventListener: (type: string, listener: (event: any) => void, capture?: boolean) => void}} form
   * @param {(this: any, event?: any) => any} handler
   * @returns {(this: any, event?: any) => any}
   */
  function zooUserSubmitOnly(form, handler) {
    var gestureAt = -Infinity;
    form.addEventListener('click', function(event) {
      var target = event && event.target;
      var button = target && target.closest ? target.closest('button, input[type="submit"]') : null;
      if (event.isTrusted === true && button && button.type === 'submit') gestureAt = Date.now();
    }, true);
    form.addEventListener('keydown', function(event) {
      if (event && event.isTrusted === true && event.key === 'Enter') gestureAt = Date.now();
    }, true);
    return function(event) {
      var fresh = Date.now() - gestureAt <= ZOO_USER_SUBMIT_MS;
      gestureAt = -Infinity;
      if (!fresh) {
        if (event && event.preventDefault) event.preventDefault();
        return undefined;
      }
      return handler.call(this, event);
    };
  }
