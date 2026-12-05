
import {
    Box,
    Stack,
    Typography,
    TextField,
    Button,
    IconButton,
    Divider,
    Paper,
} from "@mui/material";

import AddRoundedIcon from "@mui/icons-material/AddRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import CoffeeRoundedIcon from "@mui/icons-material/CoffeeRounded";

export default function BreakConfigurationFields({
    value = [],
    onChange,
}) {

    const breaks = Array.isArray(value)
        ? value
        : [];

    // Calculate total configured break time.

    const totalMinutes = breaks.reduce(
        (total, item) =>
            total + Math.max(
                0,
                Number(item.durationMinutes) || 0
            ),
        0
    );

    // Add a new break.

    const handleAddBreak = () => {

        if (breaks.length >= 20) return;

        onChange([
            ...breaks,
            {
                breakName: "",
                durationMinutes: 10,
            },
        ]);
    };

    // Update an individual break.

    const handleUpdateBreak = (
        index,
        field,
        fieldValue
    ) => {

        onChange(
            breaks.map((item, rowIndex) =>
                rowIndex === index
                    ? {
                        ...item,
                        [field]: fieldValue,
                    }
                    : item
            )
        );
    };

    // Remove a break from the configuration.

    const handleRemoveBreak = (index) => {

        onChange(
            breaks.filter(
                (_, rowIndex) => rowIndex !== index
            )
        );
    };

    return (
        <Paper
            elevation={0}
            sx={{
                p: 2,
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 2.5,
                bgcolor: "#f8fafc",
                width: "100%",
                boxSizing: "border-box",
            }}
        >

            {/* SECTION HEADER */}

            <Box
                sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    mb: 0.5,
                }}
            >
                <CoffeeRoundedIcon
                    sx={{ color: "#2563eb" }}
                />

                <Typography
                    fontWeight={700}
                    fontSize={15}
                >
                    Break Configuration
                </Typography>
            </Box>

            <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mb: 2 }}
            >
                Configure the permitted daily breaks for this Indexer.
            </Typography>

            <Divider sx={{ mb: 2 }} />

            {/* COLUMN HEADINGS */}

            {breaks.length > 0 && (
                <Box
                    sx={{
                        display: "grid",
                        gridTemplateColumns:
                            "minmax(0, 1fr) 100px 36px",
                        gap: 1,
                        mb: 1,
                    }}
                >
                    <Typography
                        fontSize={12}
                        fontWeight={600}
                    >
                        Break Name
                    </Typography>

                    <Typography
                        fontSize={12}
                        fontWeight={600}
                    >
                        Minutes
                    </Typography>

                    <Box />
                </Box>
            )}

            {/* BREAK ROWS */}

            <Stack spacing={1.5}>

                {breaks.map((item, index) => (

                    <Box
                        key={index}
                        sx={{
                            display: "grid",
                            gridTemplateColumns:
                                "minmax(0, 1fr) 100px 36px",
                            alignItems: "center",
                            gap: 1,
                        }}
                    >

                        <TextField
                            fullWidth
                            size="small"
                            placeholder="Break name"

                            value={
                                item.breakName || ""
                            }

                            onChange={(event) =>
                                handleUpdateBreak(
                                    index,
                                    "breakName",
                                    event.target.value
                                )
                            }

                            inputProps={{
                                maxLength: 100,
                                "aria-label":
                                    `Break ${index + 1} name`,
                            }}

                            sx={{
                                bgcolor: "#ffffff",
                                minWidth: 0,
                            }}
                        />

                        <TextField
                            fullWidth
                            size="small"
                            type="number"

                            value={
                                item.durationMinutes ?? ""
                            }

                            onChange={(event) =>
                                handleUpdateBreak(
                                    index,
                                    "durationMinutes",
                                    event.target.value
                                )
                            }

                            inputProps={{
                                min: 1,
                                max: 480,
                                step: 1,
                                "aria-label":
                                    `Break ${index + 1} duration`,
                            }}

                            sx={{
                                bgcolor: "#ffffff",
                            }}
                        />

                        <IconButton
                            size="small"
                            color="error"
                            aria-label="Remove break"
                            onClick={() =>
                                handleRemoveBreak(index)
                            }
                        >
                            <DeleteOutlineRoundedIcon
                                fontSize="small"
                            />
                        </IconButton>

                    </Box>
                ))}

            </Stack>

            {breaks.length === 0 && (
                <Typography
                    color="text.secondary"
                    fontSize={13}
                    sx={{ mb: 1 }}
                >
                    No breaks configured.
                </Typography>
            )}

            {/* ADD BREAK BUTTON */}

            <Button
                fullWidth
                variant="outlined"
                startIcon={<AddRoundedIcon />}
                onClick={handleAddBreak}
                disabled={breaks.length >= 20}

                sx={{
                    mt: 2,
                    borderStyle: "dashed",
                    borderRadius: 2,
                    textTransform: "none",
                }}
            >
                Add Break
            </Button>

            <Divider sx={{ my: 2 }} />

            {/* TOTAL BREAK TIME */}

            <Box
                sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                }}
            >

                <Typography
                    fontSize={13}
                    fontWeight={600}
                >
                    Total Break Time
                </Typography>

                <Typography
                    fontWeight={800}
                    color="#15803d"
                    fontSize={16}
                >
                    {totalMinutes} minutes
                </Typography>

            </Box>

        </Paper>
    );
}
