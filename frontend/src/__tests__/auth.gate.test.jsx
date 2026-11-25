import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"

const mockState = {
  authStatus: "unauthenticated",
  authUser: null,
  authDeviceId: "dev-123",
  authError: null,
  authLoading: false,
  enroll: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  restoreSession: vi.fn(),
  profile: { name: "Test", age: 25 },
  profileLoading: false,
  fetchProfile: vi.fn(),
}

vi.mock("../store/store", () => ({
  useStore: vi.fn((selector) =>
    typeof selector === "function" ? selector(mockState) : mockState
  ),
}))

import { AuthGate } from "../App"

describe("AuthGate", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockState.authStatus = "unauthenticated"
    mockState.authUser = null
    mockState.authDeviceId = "dev-123"
    mockState.authError = null
    mockState.authLoading = false
    mockState.restoreSession = vi.fn()
  })

  it("renders loading spinner and calls restoreSession() when authStatus is idle", () => {
    mockState.authStatus = "idle"
    render(
      <AuthGate>
        <div data-testid="protected-app">Protected Content</div>
      </AuthGate>
    )

    expect(mockState.restoreSession).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("status")).toBeInTheDocument()
    expect(screen.queryByTestId("protected-app")).not.toBeInTheDocument()
  })

  it("renders LoginScreen and withholds app content when authStatus is unauthenticated", () => {
    mockState.authStatus = "unauthenticated"
    render(
      <AuthGate>
        <div data-testid="protected-app">Protected Content</div>
      </AuthGate>
    )

    expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument()
    expect(screen.queryByTestId("protected-app")).not.toBeInTheDocument()
  })

  it("renders LoginScreen and withholds app content when authStatus is enrolled", () => {
    mockState.authStatus = "enrolled"
    render(
      <AuthGate>
        <div data-testid="protected-app">Protected Content</div>
      </AuthGate>
    )

    expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument()
    expect(screen.queryByTestId("protected-app")).not.toBeInTheDocument()
  })

  it("toggles between LoginScreen and EnrollmentScreen", () => {
    mockState.authStatus = "unauthenticated"
    render(
      <AuthGate>
        <div data-testid="protected-app">Protected Content</div>
      </AuthGate>
    )

    fireEvent.click(screen.getByRole("button", { name: /enroll/i }))
    expect(screen.getByRole("heading", { name: /enroll this device/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: /sign in instead/i }))
    expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument()
  })

  it("renders children and does not render LoginScreen when authStatus is authenticated", () => {
    mockState.authStatus = "authenticated"
    render(
      <AuthGate>
        <div data-testid="protected-app">Protected Content</div>
      </AuthGate>
    )

    expect(screen.getByTestId("protected-app")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /sign in/i })).not.toBeInTheDocument()
  })
})
