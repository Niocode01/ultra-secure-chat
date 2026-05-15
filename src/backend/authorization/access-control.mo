import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Runtime "mo:core/Runtime";

/// Simple binary authorization module.
/// Tracks a single admin and a map of per-principal roles.
/// The first caller of `initialize` becomes admin; subsequent calls are no-ops.
module {
  public type UserRole = {
    #admin;
    #user;
    #guest;
  };

  public type AccessControlState = {
    var adminAssigned : Bool;
    userRoles : Map.Map<Principal, UserRole>;
  };

  /// Create a fresh authorization state (no admin yet, empty role map).
  public func initState() : AccessControlState {
    {
      var adminAssigned = false;
      userRoles = Map.empty<Principal, UserRole>();
    };
  };

  /// Assign the first caller as admin. Subsequent calls are silent no-ops.
  public func initialize(state : AccessControlState, caller : Principal) {
    if (not state.adminAssigned) {
      state.userRoles.add(caller, #admin);
      state.adminAssigned := true;
    };
  };

  /// Return the role for the given principal (#guest if unknown).
  public func getUserRole(state : AccessControlState, caller : Principal) : UserRole {
    switch (state.userRoles.get(caller)) {
      case (?role) { role };
      case null { #guest };
    };
  };

  /// Assign a role to `user`. Only admins may do this.
  public func assignRole(state : AccessControlState, caller : Principal, user : Principal, role : UserRole) {
    if (not isAdmin(state, caller)) {
      Runtime.trap("Unauthorized: Only admins can assign roles");
    };
    state.userRoles.add(user, role);
  };

  /// Returns true when `caller` has the #admin role.
  public func isAdmin(state : AccessControlState, caller : Principal) : Bool {
    switch (state.userRoles.get(caller)) {
      case (?#admin) { true };
      case _ { false };
    };
  };

  /// Promote a #guest to #user. Used during profile setup so new users can
  /// access the full app after entering their name for the first time.
  /// No-op if the principal already has #user or #admin.
  public func promoteGuest(state : AccessControlState, caller : Principal) {
    switch (state.userRoles.get(caller)) {
      case (?#admin) {};  // already privileged — leave alone
      case (?#user) {};   // already a user — no-op
      case _ {
        state.userRoles.add(caller, #user);
      };
    };
  };

  /// Returns true when `caller` meets or exceeds `requiredRole`.
  /// Role hierarchy: admin > user > guest.
  public func hasPermission(state : AccessControlState, caller : Principal, requiredRole : UserRole) : Bool {
    let callerRole = getUserRole(state, caller);
    switch (requiredRole) {
      case (#guest) { true };
      case (#user) {
        switch (callerRole) {
          case (#admin) { true };
          case (#user) { true };
          case (#guest) { false };
        };
      };
      case (#admin) { isAdmin(state, caller) };
    };
  };
};
