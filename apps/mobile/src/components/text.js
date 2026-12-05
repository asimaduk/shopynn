import { Text } from 'react-native';

const AppText = ({
    label,
    fontSize,
    variant,
    color,
    style,
    numberOfLines,
    accessibilityLabel,
    ...rest
}) => {
    return (
        <Text
            numberOfLines={numberOfLines || undefined}
            accessibilityLabel={accessibilityLabel}
            style={[
                {
                    color: color || '#333',
                    fontSize: fontSize || 15,
                    fontFamily: variant == 1 ? 'FiraSans-SemiBold' : 'FiraSans-Regular',
                },
                style,
            ]}
            {...rest}
        >
            {label}
        </Text>
    );
};

export default AppText;