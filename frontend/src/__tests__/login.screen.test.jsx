import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"

const mockState = {
  login: vi.fn(),
  authLoading: false,
  authError: null,
  authDeviceId: "dev-123",
}

vi.mock("../store/store", () => ({
  useStore: vi.fn((selector) =>
    typeof selector === "function" ? selector(mockState) : mockState
  ),
}))

import LoginScreen from "../components/LoginScreen"

describe("LoginScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockState.login = vi.fn().mockResolvedValue({ access_token: "tok" })
    mockState.authLoading = false
    mockState.authError = null
    mockState.authDeviceId = "dev-123"
  })

  it("renders email input, Sign In button, and optional switch-to-enroll button", () => {
    const onSwitchToEnroll = vi.fn()
    render(<LoginScreen onSwitchToEnroll={onSwitchToEnroll} />)

    expect(screen.getByLabelText(/email/i)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument()

    const switchBtn = screen.getByRole("button", { name: /enroll/i })
    expect(switchBtn).toBeInTheDocument()
    fireEvent.click(switchBtn)
    expect(onSwitchToEnroll).toHaveBeenCalledTimes(1)
  })

  it("does not render switch-to-enroll button when onSwitchToEnroll is omitted", () => {
    render(<LoginScreen />)

    expect(screen.queryByRole("button", { name: /enroll/i })).not.toBeInTheDocument()
  })

  it("calls login({ email }) with trimmed email on submit", async () => {
    render(<LoginScreen />)

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "  alice@example.com  " },
    })
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }))

    await waitFor(() => {
      expect(mockState.login).toHaveBeenCalledWith({ email: "alice@example.com" })
    })
  })

  it("displays validation error when email is empty and does not call login", async () => {
    const { container } = render(<LoginScreen />)

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "   " },
    })
    fireEvent.submit(container.querySelector("form"))

    expect(await screen.findByRole("alert")).toHaveTextContent(/email is required/i)
    expect(mockState.login).not.toHaveBeenCalled()
  })

  it("displays error when login rejects", async () => {
    mockState.login = vi.fn().mockRejectedValue(new Error("Invalid signature"))
    render(<LoginScreen />)

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "alice@example.com" },
    })
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid signature")
  })
})
