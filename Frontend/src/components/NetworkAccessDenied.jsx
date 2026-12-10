import { Button } from "@mui/material";

import GppBadRoundedIcon from "@mui/icons-material/GppBadRounded";
import WifiOffRoundedIcon from "@mui/icons-material/WifiOffRounded";
import LoginRoundedIcon from "@mui/icons-material/LoginRounded";

export default function NetworkAccessDenied({ onRetry }) {
    return (
        <div
            style={{
                minHeight: "100dvh",
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxSizing: "border-box",
                padding: "24px 16px",
                background:
                    "linear-gradient(135deg, #eef2ff 0%, #dbeafe 100%)",
                fontFamily: "inherit",
            }}
        >

            {/* MAIN CONTAINER */}

            <div
                style={{
                    width: "100%",
                    maxWidth: "440px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "24px",
                    textAlign: "center",
                }}
            >

                {/* PRODTRACK LOGO */}

                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "12px",
                        width: "100%",
                    }}
                >
                    <div
                        style={{
                            width: "40px",
                            height: "40px",
                            borderRadius: "10px",
                            background:
                                "linear-gradient(135deg, #667eea, #764ba2)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                            boxShadow:
                                "0 5px 15px rgba(102,126,234,0.20)",
                        }}
                    >
                        <div
                            style={{
                                width: "20px",
                                height: "20px",
                                position: "relative",
                            }}
                        >
                            <div
                                style={{
                                    position: "absolute",
                                    top: 0,
                                    left: 0,
                                    width: "12px",
                                    height: "12px",
                                    background: "#fff",
                                    borderRadius: "1px",
                                }}
                            />

                            <div
                                style={{
                                    position: "absolute",
                                    bottom: 0,
                                    right: 0,
                                    width: "12px",
                                    height: "12px",
                                    background: "#fff",
                                    borderRadius: "1px",
                                    opacity: 0.85,
                                }}
                            />
                        </div>
                    </div>

                    <span
                        style={{
                            fontSize: "23px",
                            fontWeight: 800,
                            color: "#10233d",
                            letterSpacing: "-0.5px",
                        }}
                    >
                        ProdTrack
                    </span>
                </div>

                {/* ACCESS RESTRICTED CARD */}

                <div
                    style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "32px 28px",
                        background: "#ffffff",
                        borderRadius: "24px",
                        border: "1px solid #e2e8f0",
                        boxShadow:
                            "0 16px 45px rgba(15,23,42,0.09)",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        textAlign: "center",
                    }}
                >

                    {/* SECURITY ICON */}

                    <div
                        style={{
                            width: "82px",
                            height: "82px",
                            borderRadius: "50%",
                            background: "#fee2e2",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            margin: "0 auto 22px",
                        }}
                    >
                        <GppBadRoundedIcon
                            sx={{
                                fontSize: 48,
                                color: "#dc2626",
                            }}
                        />
                    </div>

                    {/* TITLE */}

                    <h1
                        style={{
                            fontSize: "25px",
                            fontWeight: 800,
                            color: "#10233d",
                            lineHeight: 1.3,
                            margin: "0 0 10px",
                            textAlign: "center",
                            width: "100%",
                            letterSpacing: "-0.5px",
                        }}
                    >
                        Access Restricted
                    </h1>

                    {/* DESCRIPTION */}

                    <p
                        style={{
                            fontSize: "14px",
                            lineHeight: 1.7,
                            color: "#64748b",
                            margin: "0 0 24px",
                            textAlign: "center",
                            maxWidth: "320px",
                        }}
                    >
                        You are not connected to an authorized
                        office network.
                    </p>

                    {/* NETWORK WARNING */}

                    <div
                        role="alert"
                        style={{
                            width: "100%",
                            boxSizing: "border-box",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexWrap: "wrap",
                            gap: "9px",
                            padding: "14px 10px",
                            background: "#fef2f2",
                            border: "1px solid #fecaca",
                            borderRadius: "10px",
                            color: "#b91c1c",
                            fontSize: "13px",
                            fontWeight: 700,
                            textAlign: "center",
                        }}
                    >
                        <WifiOffRoundedIcon
                            sx={{
                                fontSize: 21,
                                color: "#dc2626",
                            }}
                        />

                        Unauthorized Network Detected
                    </div>

                    {/* DIVIDER */}

                    <div
                        style={{
                            width: "100%",
                            height: "1px",
                            background: "#e2e8f0",
                            margin: "24px 0 20px",
                        }}
                    />

                    {/* INSTRUCTIONS */}

                    <p
                        style={{
                            fontSize: "13.5px",
                            color: "#64748b",
                            lineHeight: 1.8,
                            margin: "0 0 24px",
                            textAlign: "center",
                            maxWidth: "340px",
                        }}
                    >
                        Please connect to your authorized office
                        network and sign in again to continue
                        accessing ProdTrack.
                    </p>

                    {/* RETURN TO SIGN IN BUTTON */}

                    <Button
                        fullWidth
                        variant="contained"
                        startIcon={<LoginRoundedIcon />}
                        onClick={onRetry}
                        sx={{
                            minHeight: 44,
                            borderRadius: "10px",
                            textTransform: "none",
                            fontSize: 14,
                            fontWeight: 700,
                            bgcolor: "#2f6df6",
                            boxShadow: "none",
                            "&:hover": {
                                bgcolor: "#245bd6",
                                boxShadow: "none",
                            },
                        }}
                    >
                        Return to Sign In
                    </Button>

                    {/* SUPPORT MESSAGE */}

                    <p
                        style={{
                            fontSize: "12px",
                            color: "#8491a3",
                            lineHeight: 1.6,
                            margin: "20px 0 0",
                            textAlign: "center",
                            width: "100%",
                        }}
                    >
                        Contact your Administrator if the
                        problem persists.
                    </p>

                </div>

                {/* FOOTER */}

                <div
                    style={{
                        fontSize: "11.5px",
                        color: "#64748b",
                        textAlign: "center",
                        width: "100%",
                        lineHeight: 1.6,
                    }}
                >
                    ProdTrack · Secure Office Network Access
                </div>

            </div>
        </div>
    );
}