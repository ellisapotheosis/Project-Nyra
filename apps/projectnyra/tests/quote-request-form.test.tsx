import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { QuoteRequestForm } from "@/components/quotes/quote-request-form";

describe("synthetic quote preview arithmetic", () => {
  it("retains finite initial ratios and submits only on the intended action", () => {
    const onSubmit = jest.fn();
    render(<QuoteRequestForm onSubmit={onSubmit} />);
    expect(screen.getByText("80.0%")).toBeInTheDocument();
    expect(screen.queryByText("Unavailable")).not.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({property_value:450000, loan_amount:360000}));
  });
  it("keeps a cleared rate distinct from an explicitly entered zero", () => {
    render(<QuoteRequestForm onSubmit={jest.fn()} />);
    const rate = screen.getByLabelText("Base Interest Rate (%)");
    fireEvent.change(rate, {target:{value:""}});
    expect(rate).toHaveValue(null);
    expect(screen.getByRole("button")).toBeDisabled();
    fireEvent.change(rate, {target:{value:"0"}});
    expect(screen.getByRole("button")).not.toBeDisabled();
  });
  it("computes zero-interest DTI with straight-line principal", () => {
    render(<QuoteRequestForm onSubmit={jest.fn()} />);
    fireEvent.change(screen.getByLabelText("Base Interest Rate (%)"), { target: { value: "0" } });
    expect(screen.getByText("20.5%")).toBeInTheDocument();
    expect(screen.queryByText("NaN%")).not.toBeInTheDocument();
  });
  it("does not display a fabricated LTV or submit a zero property value", () => {
    const onSubmit = jest.fn();
    const { container } = render(<QuoteRequestForm onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText("Property Value"), {target:{value:"0"}});
    expect(screen.queryByText("Infinity%")).not.toBeInTheDocument();
    expect(screen.getByRole("button")).toBeDisabled();
    fireEvent.submit(container.querySelector("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it("abstains when income is missing instead of fabricating DTI", () => {
    const { container } = render(<QuoteRequestForm onSubmit={jest.fn()} />);
    const input = container.querySelector('input[name="monthly_gross_income"]')!;
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.queryByText("Infinity%")).not.toBeInTheDocument();
    expect(screen.queryByText("NaN%")).not.toBeInTheDocument();
    expect(screen.getByRole("button")).toBeDisabled();
  });
  it.each(["monthly_gross_income", "monthly_debt_payments", "annual_property_tax",
    "annual_home_insurance", "monthly_hoa", "property_value", "loan_amount"])(
    "accepts cents without a native step mismatch for %s", (name) => {
      const onSubmit = jest.fn();
      const { container } = render(<QuoteRequestForm onSubmit={onSubmit} />);
      const input = container.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      fireEvent.change(input, { target: { value: "8000.25" } });
      expect(input).toHaveAttribute("step", "0.01");
      expect(input).toHaveAttribute("min", "0");
      expect(input.validity.stepMismatch).toBe(false);
      fireEvent.click(screen.getByRole("button"));
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ [name]: 8000.25 }));
    },
  );
  it("does not submit amounts with fractional cents", () => {
    const onSubmit = jest.fn();
    const { container } = render(<QuoteRequestForm onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText("Monthly Gross Income"), { target: { value: "8000.251" } });
    expect(screen.getByRole("button")).toBeDisabled();
    fireEvent.submit(container.querySelector("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
