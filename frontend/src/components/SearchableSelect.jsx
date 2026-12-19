import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X } from 'lucide-react';

/**
 * SearchableSelect
 * ----------------
 * Reusable searchable dropdown component.
 * - Clicking or focusing opens the dropdown and initially shows all options.
 * - Typing filters options by label or value in real time.
 * - Clicking any item selects it and closes the dropdown.
 */
function SearchableSelect({
    options = [],
    value = '',
    onChange,
    placeholder = 'Search or select...',
    emptyLabel = '',
    disabled = false,
    className = 'filter-select',
    style = {},
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [searchText, setSearchText] = useState('');
    const [menuPos, setMenuPos] = useState(null);
    const containerRef = useRef(null);
    const dropdownRef = useRef(null);
    const inputRef = useRef(null);

    const selectedOption = options.find((opt) => String(opt.value) === String(value));

    const updatePosition = useCallback(() => {
        if (!containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();
        setMenuPos({
            top: rect.bottom + 4,
            left: rect.left,
            width: rect.width,
        });
    }, []);

    useEffect(() => {
        const handleClickOutside = (event) => {
            const insideTrigger = containerRef.current && containerRef.current.contains(event.target);
            const insideMenu = dropdownRef.current && dropdownRef.current.contains(event.target);
            if (!insideTrigger && !insideMenu) {
                setIsOpen(false);
                setSearchText('');
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (!isOpen) return;
        updatePosition();
        window.addEventListener('resize', updatePosition);
        window.addEventListener('scroll', updatePosition, true);
        return () => {
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, true);
        };
    }, [isOpen, updatePosition]);

    const normalizedQuery = searchText.trim().toLowerCase();
    const filteredOptions = normalizedQuery
        ? options.filter(
            (opt) =>
                String(opt.label || '').toLowerCase().includes(normalizedQuery) ||
                String(opt.value || '').toLowerCase().includes(normalizedQuery)
        )
        : options;

    const handleOpen = () => {
        if (disabled) return;
        setSearchText('');
        setIsOpen(true);
    };

    const handleSelect = (newValue) => {
        onChange(newValue);
        setIsOpen(false);
        setSearchText('');
        if (inputRef.current) {
            inputRef.current.blur();
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Escape') {
            setIsOpen(false);
            setSearchText('');
        } else if (e.key === 'Enter' && isOpen) {
            e.preventDefault();
            if (filteredOptions.length > 0) {
                handleSelect(filteredOptions[0].value);
            }
        }
    };

    const displayValue = isOpen
        ? searchText
        : selectedOption
            ? selectedOption.label
            : '';

    return (
        <div
            ref={containerRef}
            style={{
                position: 'relative',
                minWidth: style.minWidth || '180px',
                width: style.width || 'auto',
                ...style,
            }}
        >
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Search
                    size={14}
                    style={{
                        position: 'absolute',
                        left: '0.75rem',
                        color: 'var(--text-muted)',
                        pointerEvents: 'none',
                        zIndex: 1,
                    }}
                />
                <input
                    ref={inputRef}
                    type="text"
                    className={className}
                    value={displayValue}
                    placeholder={selectedOption ? selectedOption.label : (emptyLabel || placeholder)}
                    disabled={disabled}
                    onFocus={handleOpen}
                    onClick={handleOpen}
                    onChange={(e) => {
                        setSearchText(e.target.value);
                        if (!isOpen) setIsOpen(true);
                    }}
                    onKeyDown={handleKeyDown}
                    style={{
                        width: '100%',
                        paddingLeft: '2.1rem',
                        paddingRight: value && emptyLabel ? '3.1rem' : '2rem',
                        cursor: disabled ? 'not-allowed' : 'text',
                    }}
                />
                {value !== '' && value !== null && value !== undefined && emptyLabel && !disabled && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            handleSelect('');
                        }}
                        title="Clear selection"
                        style={{
                            position: 'absolute',
                            right: '1.75rem',
                            background: 'none',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '2px',
                        }}
                    >
                        <X size={13} />
                    </button>
                )}
                <button
                    type="button"
                    tabIndex={-1}
                    disabled={disabled}
                    onClick={() => (isOpen ? setIsOpen(false) : handleOpen())}
                    style={{
                        position: 'absolute',
                        right: '0.55rem',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: disabled ? 'not-allowed' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '2px',
                    }}
                >
                    <ChevronDown
                        size={15}
                        style={{
                            transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                            transition: 'transform 0.15s ease',
                        }}
                    />
                </button>
            </div>

            {isOpen && menuPos && createPortal(
                <div
                    ref={dropdownRef}
                    style={{
                        position: 'fixed',
                        top: `${menuPos.top}px`,
                        left: `${menuPos.left}px`,
                        width: `${menuPos.width}px`,
                        maxHeight: '240px',
                        overflowY: 'auto',
                        background: 'var(--card-bg, #ffffff)',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-md, 8px)',
                        boxShadow: 'var(--shadow-lg)',
                        zIndex: 3000,
                    }}
                >
                    {emptyLabel && !normalizedQuery && (
                        <div
                            onMouseDown={(e) => {
                                e.preventDefault();
                                handleSelect('');
                            }}
                            style={{
                                padding: '0.55rem 0.85rem',
                                fontSize: '0.85rem',
                                cursor: 'pointer',
                                color: value === '' ? 'var(--primary)' : 'var(--text-secondary)',
                                fontWeight: value === '' ? 700 : 500,
                                background: value === '' ? 'rgba(var(--primary-rgb, 164, 18, 63), 0.08)' : 'transparent',
                                borderBottom: '1px solid var(--border)',
                            }}
                        >
                            {emptyLabel}
                        </div>
                    )}

                    {filteredOptions.length === 0 ? (
                        <div style={{ padding: '0.75rem 0.85rem', fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                            No matching options
                        </div>
                    ) : (
                        filteredOptions.map((opt) => {
                            const isSelected = String(opt.value) === String(value);
                            return (
                                <div
                                    key={String(opt.value)}
                                    onMouseDown={(e) => {
                                        e.preventDefault();
                                        handleSelect(opt.value);
                                    }}
                                    style={{
                                        padding: '0.55rem 0.85rem',
                                        fontSize: '0.85rem',
                                        cursor: 'pointer',
                                        color: isSelected ? 'var(--primary)' : 'var(--text-primary)',
                                        fontWeight: isSelected ? 700 : 500,
                                        background: isSelected ? 'rgba(var(--primary-rgb, 164, 18, 63), 0.1)' : 'transparent',
                                        borderBottom: '1px solid var(--border)',
                                    }}
                                    onMouseEnter={(e) => {
                                        if (!isSelected) e.currentTarget.style.background = 'var(--bg-tertiary)';
                                    }}
                                    onMouseLeave={(e) => {
                                        if (!isSelected) e.currentTarget.style.background = 'transparent';
                                    }}
                                >
                                    {opt.label}
                                </div>
                            );
                        })
                    )}
                </div>,
                document.body
            )}
        </div>
    );
}

export default SearchableSelect;
